'use server';

import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { revalidateTag } from 'next/cache';
import { z } from 'zod';
import appConfig from '@/cms.config';
import type { AnyField, ObjectSchema } from '@/cms/core/config';
import { sanitizeRichText } from '@/cms/core/richtext';
import { buildObjectSchema } from '@/cms/core/schema-gen';
import { definicionDeColeccion } from '@/cms/core/collections';
import { contentTag, schemaForType } from '@/cms/core/content';
import {
  COLUMNA_DEL_IDIOMA_POR_DEFECTO,
  codigoDeColumna,
  columnaDeIdiomaOpcional,
  idiomaPorDefecto,
} from '@/cms/core/idiomas';
import { avisar, type ClaveAvisada } from '@/cms/core/aviso';
import { contentEntries, getDb, revisions } from '@/cms/db';
import type { ActionFieldError } from './pipeline';
import { defineAction, fail, failFields, fieldsFromZod, ok } from './pipeline';

/**
 * Server Actions de contenido (SPEC §5.3).
 *
 * Todas se construyen con `defineAction`, que es lo que garantiza el orden del pipeline y el
 * chequeo de rol en el servidor. Hay un test que falla si aparece aquí una función exportada
 * que no pase por él (T-75-6).
 */

/**
 * El esquema del objeto que corresponde a una fila, a partir de su `type`.
 *
 * Se resuelve desde la fila y no desde el input: si viniera del cliente, bastaría con pedir
 * el guardado de un testimonio declarando `type: 'hero'` para validarlo con otro esquema.
 */
function schemaFor(type: string): ObjectSchema | null {
  return schemaForType(type);
}

/**
 * Limpia los campos de richtext antes de validar (SPEC §5.3, "sanitiza richtext").
 *
 * Limpiar y no rechazar es deliberado, y el motivo está en `sanitizeRichText`: con el
 * autosave de §8, rechazar significa fallar en bucle cada dos segundos mientras el editor
 * sigue escribiendo sin saber que no se guarda nada.
 */
function sanitizeRichTextFields(
  schema: ObjectSchema,
  data: Record<string, unknown>
): Record<string, unknown> {
  const salida: Record<string, unknown> = { ...data };

  for (const [name, field] of Object.entries(schema.fields) as [string, AnyField][]) {
    if (field.kind !== 'richtext') continue;

    const valor = salida[name];
    // **Solo se sanea lo que ya es un objeto.** `sanitizeRichText` devuelve un documento
    // vacío ante cualquier otra cosa, que es lo correcto para ella, pero encadenado con la
    // validación abre una vía de borrado silencioso: un `body: null` o un `body: "texto"`
    // —un estado sin inicializar en el editor, una respuesta a medias— se convertiría en un
    // documento vacío, pasaría el esquema laxo y **se guardaría encima del contenido que
    // había**, cada dos segundos, hasta no dejar nada que recuperar.
    //
    // Dejándolo pasar, lo rechaza la validación, que es donde tiene que morir.
    if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) continue;

    salida[name] = sanitizeRichText(valor);
  }

  return salida;
}

// ── Idiomas ──────────────────────────────────────────────────────────────────────────────

/**
 * El campo `idioma` de todas las actions de contenido (spec 17 §5.3): el **código** de
 * `cms.config.ts`, nunca el valor de la columna. Opcional para que las llamadas de antes de que
 * hubiera idiomas sigan escribiendo donde escribían, en el de por defecto.
 */
const idiomaInput = z.string().min(1).max(20).optional();

/**
 * Lo que responde una action a la que le llega un idioma que el sitio no declara.
 *
 * Antes de tocar la base de datos, y no como un filtro que simplemente no encuentra nada: en
 * `createItem`, un idioma inventado **crearía** una fila que no se ve desde ningún sitio.
 */
function idiomaDesconocido() {
  return fail('NOT_FOUND', 'Ese idioma no está declarado en este sitio.');
}

/** La fila de una clave en un idioma. `hero` existe una vez por idioma (spec 17 §5.2). */
function deLaEntrada(key: string, locale: string) {
  return and(eq(contentEntries.key, key), eq(contentEntries.locale, locale));
}

/**
 * Cómo aparece una entrada en la auditoría: con su idioma, salvo el de por defecto.
 *
 * Sin el idioma, el rastro de «se publicó `hero`» no diría cuál de los dos `hero` cambió, que es
 * justo lo que se mira cuando alguien pregunta por qué la web en inglés enseña otra cosa. El de
 * por defecto va sin sufijo para que el rastro de un sitio con un solo idioma sea el de siempre.
 */
function enLaAuditoria(key: string, idioma: string | undefined): string {
  return idioma === undefined || idioma === idiomaPorDefecto().codigo ? key : `${key}@${idioma}`;
}

const saveDraftInput = z.object({
  key: z.string().min(1).max(200),
  idioma: idiomaInput,
  data: z.record(z.string(), z.unknown()),
  // El `version` que el panel tiene en la mano. Entero y no negativo: cualquier otra cosa es
  // un cliente roto, y aceptarla haría que el bloqueo optimista comparase contra basura.
  version: z.number().int().min(0),
});

export const saveDraft = defineAction({
  name: 'content.saveDraft',
  role: 'editor',
  bucket: 'saveDraft',
  input: saveDraftInput,
  targetType: 'content',
  targetId: (input) => enLaAuditoria(input.key, input.idioma),
  handler: async (input, session) => {
    const locale = columnaDeIdiomaOpcional(input.idioma);
    if (locale === null) return idiomaDesconocido();

    const db = getDb();

    const [row] = await db
      .select({ type: contentEntries.type })
      .from(contentEntries)
      .where(deLaEntrada(input.key, locale))
      .limit(1);

    if (row === undefined) return fail('NOT_FOUND');

    const schema = schemaFor(row.type);
    // El `type` sale de la base de datos, así que esto solo ocurre si `cms.config.ts` perdió
    // una sección que todavía tiene filas. Es un fallo de configuración, no del editor.
    if (schema === null) {
      return fail(
        'NOT_FOUND',
        'Esta sección ya no existe en la configuración del sitio. Avisa a quien lo administra.'
      );
    }

    const saneado = sanitizeRichTextFields(schema, input.data);

    // Esquema **laxo**: un borrador a medias tiene que poder guardarse, que es la razón de
    // que exista (SPEC §5.1). La puerta estricta es `publish`.
    const parsed = buildObjectSchema(schema, 'draft').safeParse(saneado);
    if (!parsed.success) return failFields(fieldsFromZod(parsed.error, saneado));

    // El bloqueo optimista, en la propia condición del UPDATE: comprobar la versión antes y
    // escribir después deja una ventana entre las dos operaciones por la que cabe otro
    // guardado, y el conflicto que se quiere detectar pasaría desapercibido.
    const updated = await db
      .update(contentEntries)
      .set({
        draft: parsed.data as Record<string, unknown>,
        version: sql`${contentEntries.version} + 1`,
        draftUpdatedAt: new Date(),
        updatedBy: session.userId,
        // Siempre `changed`, incluso si nunca se publicó. `publishAll` itera justamente las
        // entradas en `changed` (SPEC §5.3), así que dejar en `draft` una sección recién
        // rellenada haría que "publicar todo" la saltara — y el editor vería que su primera
        // sección no se publica sin ningún error que lo explique. Que nunca se haya publicado
        // se sabe por `published IS NULL`, que ya está en la fila.
        status: 'changed',
      })
      .where(and(deLaEntrada(input.key, locale), eq(contentEntries.version, input.version)))
      .returning({ version: contentEntries.version });

    const fila = updated[0];
    if (fila === undefined) return fail('VERSION_CONFLICT');

    // Se devuelve el **nuevo** `version` para que el panel siga guardando sin recargar.
    // Devolver el viejo invitaría a que el cliente lo incrementara por su cuenta, que es
    // exactamente cómo se rompe un bloqueo optimista (spec de fase §3.4).
    return ok({ version: fila.version });
  },
});

// ── Publicación ──────────────────────────────────────────────────────────────────────────

/** SPEC §4: "Retención: máximo 20 revisiones por entrada". */
const MAX_REVISIONS = 20;

/**
 * Cuántas entradas publica como mucho un `publishAll`.
 *
 * El bucle hace una transacción por entrada, en secuencia, dentro de una Server Action. Con
 * tres singletons no pasa nada; con una colección de doscientos elementos modificados, choca
 * con el límite de duración de la función en un despliegue serverless. Y lo que se pierde al
 * chocar no es la publicación —lo escrito está confirmado— sino **el informe**: la petición
 * muere y el editor no sabe qué pasó con su sitio.
 *
 * El tope se **reporta** en `remaining`, y quien llama encadena las vueltas: el bucle vive en el
 * botón de "Publicar todo" (#119), donde cada llamada es corta y ninguna choca con el límite de
 * duración. Un límite silencioso sería peor que no tenerlo: leer `published: [...]` sin más da a
 * entender que ya está todo.
 *
 * ## Por qué el bucle está en el cliente y no aquí (ADR-600)
 *
 * Subir el tope solo mueve el problema: con mil entradas se choca igual. Las otras salidas eran
 * una operación en segundo plano —que exige una cola que `SPEC.md` §2 no contempla, y en la que
 * el editor deja de ver el resultado— o publicar en menos transacciones, que rompería el
 * todo-o-nada **por entrada** de ADR-401.
 *
 * Encadenar desde el cliente conserva las dos propiedades que importan: cada entrada sigue yendo
 * en su transacción, y el informe se acumula y se ve entero al final.
 */
const MAX_PUBLISH_ALL = 100;

/**
 * El nombre visible de una sección, para los avisos de validación (SPEC §9, ADR-406).
 *
 * Si falta la etiqueta se usa la clave. Es feo a propósito: se ve en el mensaje y se corrige
 * añadiendo la etiqueta, en vez de quedarse en un valor inventado que parece correcto.
 */
function sectionLabel(type: string, schema: ObjectSchema): string {
  return schema.label ?? definicionDeColeccion(type)?.label ?? type;
}

/**
 * Traduce los problemas del esquema estricto al mensaje de SPEC §9: "Falta el Título
 * principal en Portada".
 *
 * Lo que M1 dejó a medias era esto: el esquema ya produce "Completa «Título principal» antes
 * de publicar", pero sin decir **en qué sección**, y al publicar todo el editor recibe una
 * lista de campos sin saber dónde están.
 */
function publishFieldErrors(
  error: z.ZodError,
  recibido: unknown,
  schema: ObjectSchema,
  seccion: string
): ActionFieldError[] {
  return fieldsFromZod(error, recibido).map((field) => {
    const definicion = schema.fields[field.path];
    const etiqueta = definicion?.label ?? field.path;
    return { path: field.path, message: `Falta ${etiqueta} en ${seccion}.` };
  });
}

/**
 * Serialización estable: las claves en orden, recursivamente.
 *
 * `JSON.stringify` conserva el orden de inserción, así que dos objetos con el mismo contenido
 * y las claves en distinto orden darían cadenas distintas. Comparar así diría "ha cambiado"
 * cada vez que un formulario mandara los campos en otro orden, y publicaría revisiones
 * idénticas que se comerían el presupuesto de 20 de SPEC §4.
 */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;

  if (typeof value === 'object' && value !== null) {
    const entradas = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entradas.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }

  return JSON.stringify(value) ?? 'null';
}

type PublishOutcome =
  | {
      readonly ok: true;
      readonly cambio: boolean;
      /**
       * El `type` de la fila, que se devuelve **para poder invalidar la colección**.
       *
       * Sin él, quien llama tendría que volver a consultar la base solo para saber si esa clave
       * es un elemento de colección. Ver `invalidarEntrada`.
       */
      readonly type: string;
    }
  | {
      readonly ok: false;
      readonly code: 'NOT_FOUND' | 'VERSION_CONFLICT' | 'VALIDATION_FAILED' | 'INTERNAL';
      readonly fields?: ActionFieldError[];
    };

/**
 * Publica **una** entrada, cada una en su propia transacción.
 *
 * Está separada de la action porque `publishAll` la reutiliza tal cual: ADR-401 dice que la
 * publicación masiva es todo-o-nada **por entrada** y no global, así que un campo olvidado en
 * una sección que a nadie le urge no puede bloquear el resto.
 */
async function publishEntry(
  db: ReturnType<typeof getDb>,
  key: string,
  locale: string,
  expectedVersion: number | null,
  actorId: string
): Promise<PublishOutcome> {
  return db.transaction(async (tx) => {
    // `FOR UPDATE`, que SPEC §4 exige por nombre. Sin el bloqueo, dos publicaciones
    // simultáneas de la misma entrada leerían el mismo estado anterior y escribirían **dos
    // revisiones idénticas**, perdiendo uno de los dos estados del historial.
    const [row] = await tx
      .select()
      .from(contentEntries)
      .where(deLaEntrada(key, locale))
      .limit(1)
      .for('update');

    if (row === undefined) return { ok: false, code: 'NOT_FOUND' };

    if (expectedVersion !== null && row.version !== expectedVersion) {
      return { ok: false, code: 'VERSION_CONFLICT' };
    }

    const schema = schemaFor(row.type);
    if (schema === null) return { ok: false, code: 'NOT_FOUND' };

    // Esquema **estricto**: esta es la puerta de publicación, y el único sitio donde exigir
    // los campos requeridos tiene sentido, porque aquí sí hay alguien a quien pedírselos.
    const parsed = buildObjectSchema(schema, 'strict').safeParse(row.draft);
    if (!parsed.success) {
      return {
        ok: false,
        code: 'VALIDATION_FAILED',
        fields: publishFieldErrors(parsed.error, row.draft, schema, sectionLabel(row.type, schema)),
      };
    }

    const entrante = parsed.data as Record<string, unknown>;

    // Publicar algo idéntico a lo ya publicado no genera revisión ni toca la fila (T-78-7).
    // Sin esto, `saveDraft` marca `changed` en cada guardado —también al escribir una letra y
    // borrarla—, y "publicar todo" iría creando revisiones iguales que se comen el
    // presupuesto de 20.
    if (row.published !== null && stableStringify(row.published) === stableStringify(entrante)) {
      // Sí se corrige el `status`: la fila decía "con cambios" y no los tenía.
      if (row.status !== 'published') {
        await tx
          .update(contentEntries)
          .set({ status: 'published' })
          .where(deLaEntrada(key, locale));
      }
      return { ok: true, cambio: false, type: row.type };
    }

    if (row.published !== null) {
      // **Lo que se sustituye, no lo que entra** (ADR-402): una revisión sirve para volver
      // atrás, y "atrás" es lo que había. Guardando lo entrante, la revisión más reciente
      // sería idéntica a lo publicado actual y no serviría para nada.
      await tx.insert(revisions).values({
        entryKey: key,
        locale,
        data: row.published,
        publishedBy: actorId,
      });

      // La poda, en la MISMA transacción (SPEC §4, criterio de #78): si falla, no se publica.
      // Fuera de ella, el día que fallara la tabla crecería sin límite y nadie se enteraría,
      // porque la publicación habría ido bien.
      const sobrantes = await tx
        .select({ id: revisions.id })
        .from(revisions)
        // Veinte **por idioma**: si se contaran juntas, publicar mucho en inglés se comería el
        // historial del español.
        .where(and(eq(revisions.entryKey, key), eq(revisions.locale, locale)))
        .orderBy(desc(revisions.publishedAt), desc(revisions.id))
        .offset(MAX_REVISIONS);

      if (sobrantes.length > 0) {
        await tx.delete(revisions).where(
          inArray(
            revisions.id,
            sobrantes.map((r) => r.id)
          )
        );
      }
    }

    await tx
      .update(contentEntries)
      .set({
        published: entrante,
        status: 'published',
        publishedAt: new Date(),
        updatedBy: actorId,
      })
      .where(deLaEntrada(key, locale));

    return { ok: true, cambio: true, type: row.type };
  });
}

/**
 * Invalida el caché de una entrada **y el de su colección** (issue #116).
 *
 * ## El fallo que esto arregla, que nadie había visto
 *
 * Un elemento de colección se guarda con la clave `coleccion.id` y la landing lee la lista
 * entera con `getCollection('coleccion')`, cacheada bajo `content:coleccion`. Invalidando solo
 * `content:coleccion.id` **la lista no se entera**: quien publicaba el cambio de un testimonio
 * veía "Publicado ✓" y su web seguía enseñando el texto viejo, sin ningún error por medio.
 *
 * Y el test de M3 pasaba: comprobaba que `publish` llama a `revalidateTag` con el tag de la
 * entrada, que es correcto **para un singleton**. Espiar una llamada no dice si el tag sirve
 * para algo. Lo encontró el e2e de T-K-2 al mirar la landing servida, que es exactamente lo que
 * ADR-405 dejó dicho que faltaba por comprobar.
 *
 * Se distingue por el `type` de la fila: en un singleton coincide con la clave; en un elemento
 * de colección es el nombre de la colección.
 */
function invalidarEntrada(key: string, type: string): void {
  revalidateTag(contentTag(key));

  if (type !== key) revalidateTag(contentTag(type));
}

/**
 * La misma distinción que hace `invalidarEntrada`, dicha en el vocabulario del aviso (#283).
 *
 * En un singleton el `type` de la fila coincide con la clave; en un elemento de colección es el
 * nombre de la colección. Es el único dato que separa los dos casos, y de él depende **qué tag
 * viaja hacia fuera**: el del elemento no le sirve a nadie, porque `/api/content/:key` responde
 * 404 a una clave que no está declarada en `cms.config.ts`. Ver `tagsDe`.
 */
function claveAvisada(key: string, type: string, locale: string): ClaveAvisada {
  // El código, no la columna: la web de destino no tiene por qué saber cómo se guarda el idioma
  // por defecto (spec 17 §5.8).
  const idioma = codigoDeColumna(locale);
  return type === key
    ? { key, tipo: 'singleton', idioma }
    : { key, tipo: 'item', coleccion: type, idioma };
}

export const publish = defineAction({
  name: 'content.publish',
  role: 'editor',
  bucket: 'publish',
  input: z.object({
    key: z.string().min(1).max(200),
    version: z.number().int().min(0),
    idioma: idiomaInput,
  }),
  targetType: 'content',
  targetId: (input) => enLaAuditoria(input.key, input.idioma),
  handler: async (input, session) => {
    const locale = columnaDeIdiomaOpcional(input.idioma);
    if (locale === null) return idiomaDesconocido();

    const result = await publishEntry(getDb(), input.key, locale, input.version, session.userId);

    if (!result.ok) {
      if (result.code === 'VALIDATION_FAILED') return failFields(result.fields ?? []);
      return fail(result.code);
    }

    // **Fuera de la transacción y después de escribir** (SPEC §5.3). Invalidar antes de que el
    // dato esté confirmado repuebla el caché con el estado viejo, y el editor ve que su
    // publicación no aparece sin ningún error que lo explique.
    invalidarEntrada(input.key, result.type);

    // Y el aviso hacia fuera, **solo si cambió algo de verdad** (#283). `publishEntry` devuelve
    // `cambio: false` cuando el borrador y lo publicado ya coincidían, que es lo que pasa al
    // pulsar "Publicar" dos veces seguidas: avisar ahí despertaría a la web de destino para que
    // volviera a pedir exactamente lo que ya tiene.
    if (result.cambio) {
      avisar('content.published', [claveAvisada(input.key, result.type, locale)], session);
    }

    return ok({ key: input.key, changed: result.cambio });
  },
  // Sin esto, el rastro de una publicación no distingue entre publicar de verdad y no hacer
  // nada porque no había cambios (ADR-407).
  auditMeta: (output) => ({ changed: output.changed }),
});

export const publishAll = defineAction({
  name: 'content.publishAll',
  role: 'editor',
  bucket: 'publish',
  input: z.object({ idioma: idiomaInput }),
  targetType: 'content',
  // Sin clave, pero con idioma: es lo único que distingue en el rastro un «Publicar todo» de
  // otro. Con el de por defecto no se pone nada, como en el resto.
  targetId: (input) =>
    input.idioma === undefined || input.idioma === idiomaPorDefecto().codigo
      ? undefined
      : input.idioma,
  handler: async (input, session) => {
    const locale = columnaDeIdiomaOpcional(input.idioma);
    if (locale === null) return idiomaDesconocido();

    const db = getDb();

    // **Solo el idioma que se está mirando** (ADR-1102). El botón está en el inicio del panel,
    // que enseña las secciones de un idioma; publicar también lo pendiente en los demás sería
    // publicar cosas que quien pulsa no tiene delante.
    const pendientesDelIdioma = and(
      eq(contentEntries.status, 'changed'),
      eq(contentEntries.locale, locale)
    );

    // Una cuenta aparte, y no `limit(tope + 1)` mirando cuántas volvieron. Esa versión decía
    // "queda 1" hubiera 1 o hubiera mil, porque nunca traía más de una de sobra — un número
    // que parece exacto y no lo es, que es peor que no darlo.
    const [total] = await db.select({ n: count() }).from(contentEntries).where(pendientesDelIdioma);

    const tanda = await db
      .select({ key: contentEntries.key })
      .from(contentEntries)
      .where(pendientesDelIdioma)
      .orderBy(asc(contentEntries.key))
      .limit(MAX_PUBLISH_ALL);

    // Lo que no se llega a intentar. Las que se intentan y fallan van en `failed`, que es
    // distinto: ahí sí hay algo que el editor tiene que arreglar.
    const restantes = Math.max(0, (total?.n ?? 0) - tanda.length);

    const publicadas: string[] = [];
    const fallidas: { key: string; code: string; fields?: ActionFieldError[] }[] = [];
    // Lo que se avisa hacia fuera, acumulado para mandar **un solo** aviso al final (ADR-1002).
    // Una tanda de cien entradas mandaría cien POST si se avisara dentro del bucle, y el
    // destino recibiría cien veces la orden de repedir lo mismo.
    const avisadas: ClaveAvisada[] = [];

    for (const { key } of tanda) {
      // Una transacción **por entrada** (ADR-401). Con una global, un `seo.description` a
      // medias bloquearía la publicación de todo lo demás, y el editor tendría que arreglar
      // algo que no estaba tocando para publicar lo que sí acaba de escribir.
      //
      // El precio es un estado mixto —unas secciones publicadas y otras no—, pero es visible
      // en el panel (SPEC §9: tarjeta por sección con su estado), así que no es un estado
      // oculto.
      //
      // `null` como versión esperada: aquí no hay un `version` que el editor tenga en la mano,
      // se publica lo que haya.
      // El `try` no es defensivo por costumbre: sin él, un fallo de base de datos en **una**
      // entrada —un deadlock, la conexión que se cae— sale del bucle y el envoltorio lo
      // convierte en INTERNAL. Las entradas ya publicadas seguirían escritas y confirmadas,
      // pero el editor recibiría un error genérico y ninguna lista: justo el todo-o-nada
      // global que ADR-401 descarta, colándose por la puerta de las excepciones en vez de por
      // la de la validación.
      let result: PublishOutcome;
      try {
        result = await publishEntry(db, key, locale, null, session.userId);
      } catch (error) {
        console.error(`[content.publishAll] '${key}' lanzó`, error);
        result = { ok: false, code: 'INTERNAL' };
      }

      if (result.ok) {
        publicadas.push(key);
        invalidarEntrada(key, result.type);

        // El mismo criterio que en `publish`: solo lo que cambió de verdad. Aquí la tanda sale
        // de un `status = 'changed'`, así que en principio todas cambian — pero "en principio"
        // no es una garantía, y el filtro cuesta una línea.
        if (result.cambio) avisadas.push(claveAvisada(key, result.type, locale));
      } else {
        fallidas.push({
          key,
          code: result.code,
          ...(result.fields === undefined ? {} : { fields: result.fields }),
        });
      }
    }

    // Un aviso con todo lo publicado, no uno por entrada. Y ninguno si no se publicó nada:
    // una tanda entera que falla la validación no cambia una sola respuesta de la API pública.
    if (avisadas.length > 0) avisar('content.published', avisadas, session);

    // El resultado por clave es obligatorio, no informativo: sin él el editor no sabe qué se
    // publicó y qué se quedó fuera (ADR-401).
    return ok({ published: publicadas, failed: fallidas, remaining: restantes });
  },
  auditMeta: (output) => ({
    published: output.published,
    failed: output.failed.map((f) => f.key),
    remaining: output.remaining,
  }),
});

/**
 * Se queda solo con los campos que **hoy** encajan con el esquema, descartando el resto.
 *
 * Es la aplicación de ADR-404 a la operación inversa: allí, un contenido que dejó de encajar
 * con `cms.config.ts` no puede romper la lectura; aquí, no puede colarse de vuelta al
 * borrador.
 *
 * El caso: alguien quita o renombra un campo en la config y después el editor restaura una
 * revisión anterior al cambio. Sin este filtro, el borrador queda con campos que el
 * formulario —generado desde la config— **no pinta**, y al publicar el esquema estricto los
 * rechaza por desconocidos. El editor se queda encerrado: no puede publicar y no puede
 * arreglar lo que se lo impide, porque no lo ve.
 *
 * Descartar tiene coste —pierde un valor viejo— pero es un valor que de todas formas ya no
 * podía editar. Queda en el log del servidor, porque hacerlo en silencio deja un contenido
 * incompleto sin explicación.
 */
function pickValidFields(
  schema: ObjectSchema,
  data: unknown,
  contexto: string
): Record<string, unknown> {
  const source: Record<string, unknown> =
    typeof data === 'object' && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};

  const salida: Record<string, unknown> = {};
  const descartados: string[] = [];

  for (const [name, field] of Object.entries(schema.fields) as [string, AnyField][]) {
    const valor = source[name];
    if (valor === undefined) continue;

    // Campo a campo y con el esquema laxo: comprueba el tipo, no la presencia. Validar el
    // objeto entero descartaría todo por un solo campo estropeado.
    const parsed = buildObjectSchema(
      { kind: 'object', fields: { [name]: field } },
      'draft'
    ).safeParse({ [name]: valor });

    if (parsed.success) {
      salida[name] = (parsed.data as Record<string, unknown>)[name];
    } else {
      descartados.push(name);
    }
  }

  // Las claves que ya no están en la config ni se miran, y también cuentan como descartadas.
  const desconocidas = Object.keys(source).filter((name) => !(name in schema.fields));

  if (descartados.length > 0 || desconocidas.length > 0) {
    console.error(
      `[content:${contexto}] al restaurar se descartan campos que ya no encajan con cms.config.ts:`,
      [...descartados, ...desconocidas]
    );
  }

  return salida;
}

// ── Deshacer ─────────────────────────────────────────────────────────────────────────────

export const revertDraft = defineAction({
  name: 'content.revertDraft',
  role: 'editor',
  bucket: 'saveDraft',
  input: z.object({ key: z.string().min(1).max(200), idioma: idiomaInput }),
  targetType: 'content',
  targetId: (input) => enLaAuditoria(input.key, input.idioma),
  handler: async (input, session) => {
    const locale = columnaDeIdiomaOpcional(input.idioma);
    if (locale === null) return idiomaDesconocido();

    const db = getDb();

    return db.transaction(async (tx) => {
      // `FOR UPDATE` por el mismo motivo que en `publish`: entre leer lo publicado y
      // escribirlo en el borrador cabe otra publicación, y el editor se quedaría con un
      // borrador que no es ninguno de los dos estados.
      const [row] = await tx
        .select()
        .from(contentEntries)
        .where(deLaEntrada(input.key, locale))
        .limit(1)
        .for('update');

      if (row === undefined) return fail('NOT_FOUND');

      // Descartar los cambios exige tener algo a lo que volver. Sin publicar, no lo hay, y
      // vaciar el borrador sería destruir lo único que existe.
      if (row.published === null) return fail('NEVER_PUBLISHED');

      const [actualizada] = await tx
        .update(contentEntries)
        .set({
          // ADR-404 aplicado a la escritura: lo publicado puede ser anterior a un cambio de
          // `cms.config.ts`, y devolverlo tal cual al borrador dejaría al editor con campos
          // que su formulario no pinta y que el publicado rechaza.
          draft: pickValidFields(
            schemaFor(row.type) ?? { kind: 'object', fields: {} },
            row.published,
            input.key
          ),
          // Borrador y publicado vuelven a coincidir, que es la definición de `published`
          // en SPEC §4.
          status: 'published',
          // La versión sube igual: para el bloqueo optimista esto **es** una escritura, y no
          // subirla dejaría que un guardado en curso con la versión vieja pisara el
          // descarte sin detectar el conflicto.
          version: sql`${contentEntries.version} + 1`,
          draftUpdatedAt: new Date(),
          updatedBy: session.userId,
        })
        .where(deLaEntrada(input.key, locale))
        .returning({ version: contentEntries.version });

      return ok({ version: actualizada!.version });
    });
  },
});

export const restoreRevision = defineAction({
  name: 'content.restoreRevision',
  role: 'editor',
  bucket: 'saveDraft',
  input: z.object({
    key: z.string().min(1).max(200),
    revisionId: z.string().uuid(),
    idioma: idiomaInput,
  }),
  targetType: 'content',
  targetId: (input) => enLaAuditoria(input.key, input.idioma),
  handler: async (input, session) => {
    const locale = columnaDeIdiomaOpcional(input.idioma);
    if (locale === null) return idiomaDesconocido();

    const db = getDb();

    return db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(contentEntries)
        .where(deLaEntrada(input.key, locale))
        .limit(1)
        .for('update');

      if (row === undefined) return fail('NOT_FOUND');

      // **La revisión se busca por id Y por clave.** Buscarla solo por id dejaría restaurar
      // el contenido de una sección dentro de otra: los identificadores son adivinables por
      // fuerza bruta y el editor tiene permiso para tocar todo el contenido, así que el
      // resultado no sería un escalado de privilegios, pero sí un destrozo silencioso —el
      // texto del hero apareciendo dentro de un testimonio— que nadie sabría explicar.
      //
      // Y **por idioma**, por lo mismo (spec 17 §5.2): `hero` tiene la misma clave en los dos
      // idiomas, así que sin este filtro una revisión del español se restauraría en el inglés.
      const [revision] = await tx
        .select({ data: revisions.data })
        .from(revisions)
        .where(
          and(
            eq(revisions.id, input.revisionId),
            eq(revisions.entryKey, input.key),
            eq(revisions.locale, locale)
          )
        )
        .limit(1);

      if (revision === undefined) return fail('NOT_FOUND');

      const [actualizada] = await tx
        .update(contentEntries)
        .set({
          // **Al borrador, no a lo publicado** (SPEC §9: "historial con Restaurar que lleva
          // a borrador, nunca publica directo"). Volver atrás sigue siendo una acción
          // deliberada de dos pasos: restaurar y luego publicar. Publicar directamente
          // convertiría un clic exploratorio en el historial en un cambio del sitio público.
          draft: pickValidFields(
            schemaFor(row.type) ?? { kind: 'object', fields: {} },
            revision.data,
            input.key
          ),
          status: 'changed',
          version: sql`${contentEntries.version} + 1`,
          draftUpdatedAt: new Date(),
          updatedBy: session.userId,
        })
        .where(deLaEntrada(input.key, locale))
        .returning({ version: contentEntries.version });

      return ok({ version: actualizada!.version });
    });
  },
});

// ── Rellenar desde el idioma por defecto ─────────────────────────────────────────────────

/**
 * Copia el **borrador** del idioma por defecto sobre el de otro idioma (spec 17 §5.3).
 *
 * Existe porque los campos no se comparten entre idiomas (ADR-1101): sin esto, traducir la
 * portada obliga a volver a elegir la misma imagen y escribir el mismo enlace. Es el «Fill in
 * from another locale» de Strapi.
 *
 * Tres decisiones, y las tres son para que no sorprenda:
 *
 * - **El borrador, no lo publicado.** Quien traduce suele hacerlo mientras se escribe el
 *   original, y lo que quiere es lo último que hay, no lo último que salió.
 * - **Como un guardado, no como una publicación.** Sube la versión, deja `changed` y no toca
 *   `published`: lo copiado está en español y salir así a la web en inglés sería un error que
 *   nadie ha decidido cometer.
 * - **Con bloqueo optimista**, como `saveDraft`. Sustituye todo lo escrito, así que si alguien ha
 *   guardado algo desde que el panel cargó la página, se para en vez de pisarlo.
 *
 * Solo singletons. En una lista los elementos no están enlazados entre idiomas —el testimonio
 * inglés no «es» ninguno de los españoles— y no hay de dónde copiar.
 */
export const rellenarDesdeIdiomaPorDefecto = defineAction({
  name: 'content.rellenarDesdeIdiomaPorDefecto',
  role: 'editor',
  bucket: 'saveDraft',
  input: z.object({
    key: z.string().min(1).max(200),
    idioma: z.string().min(1).max(20),
    version: z.number().int().min(0),
  }),
  targetType: 'content',
  targetId: (input) => enLaAuditoria(input.key, input.idioma),
  handler: async (input, session) => {
    const locale = columnaDeIdiomaOpcional(input.idioma);
    if (locale === null) return idiomaDesconocido();

    // Copiar el idioma por defecto sobre sí mismo no hace nada útil y sí sube la versión, lo que
    // daría un conflicto falso al siguiente guardado del editor que lo pulsó.
    if (locale === COLUMNA_DEL_IDIOMA_POR_DEFECTO) {
      return fail('CONFLICT', 'Este ya es el idioma por defecto: no hay nada que copiar.');
    }

    if (!Object.hasOwn(appConfig.singletons, input.key)) {
      return fail('CONFLICT', 'Solo se puede rellenar una sección fija, no un elemento de lista.');
    }

    const schema = schemaFor(input.key);
    if (schema === null) return fail('NOT_FOUND');

    const db = getDb();

    return db.transaction(async (tx) => {
      const [origen] = await tx
        .select({ draft: contentEntries.draft })
        .from(contentEntries)
        .where(deLaEntrada(input.key, COLUMNA_DEL_IDIOMA_POR_DEFECTO))
        .limit(1);

      // Sin fila en el idioma por defecto no hay nada escrito. Copiar un vacío borraría lo que el
      // editor tuviera en este idioma a cambio de nada.
      if (origen === undefined) return fail('NOT_FOUND');

      // El mismo filtro que restaurar una revisión: lo copiado puede no encajar ya con
      // `cms.config.ts`, y se queda solo con lo que el formulario sabe pintar.
      const copiado = pickValidFields(schema, origen.draft, enLaAuditoria(input.key, input.idioma));

      const [actualizada] = await tx
        .update(contentEntries)
        .set({
          draft: copiado,
          status: 'changed',
          version: sql`${contentEntries.version} + 1`,
          draftUpdatedAt: new Date(),
          updatedBy: session.userId,
        })
        .where(and(deLaEntrada(input.key, locale), eq(contentEntries.version, input.version)))
        .returning({ version: contentEntries.version });

      if (actualizada !== undefined) return ok({ version: actualizada.version });

      // El `UPDATE` no tocó nada, y eso tiene dos causas que no se pueden confundir: que la
      // versión haya cambiado, o que el idioma destino no tenga fila —nadie ha abierto todavía
      // su editor, que es quien la crea—. Responder `VERSION_CONFLICT` a lo segundo haría decir
      // al panel «otra persona guardó cambios mientras editabas» cuando no hay nadie más.
      const [destino] = await tx
        .select({ version: contentEntries.version })
        .from(contentEntries)
        .where(deLaEntrada(input.key, locale))
        .limit(1);

      return fail(destino === undefined ? 'NOT_FOUND' : 'VERSION_CONFLICT');
    });
  },
});

// ── Colecciones ──────────────────────────────────────────────────────────────────────────

/**
 * El identificador de un elemento de colección.
 *
 * `SPEC.md` §5.3 escribe `key = collection + '.' + nanoid`. Se usa `crypto.randomUUID()` en
 * su lugar (ADR-408): la propiedad que hace falta —un identificador imposible de adivinar y
 * sin colisiones— la da igual, y viene en la plataforma. Añadir una dependencia para acortar
 * una cadena que nadie lee sería pagar una superficie de suministro por estética.
 */
function newItemKey(collection: string): string {
  return `${collection}.${crypto.randomUUID()}`;
}

/** La definición de una colección declarada en `cms.config.ts`, o `null` si no existe. */
function collectionDefinition(name: string): { schema: ObjectSchema } | null {
  return definicionDeColeccion(name);
}

const collectionInput = z.object({ collection: z.string().min(1).max(100), idioma: idiomaInput });

export const createItem = defineAction({
  name: 'content.createItem',
  role: 'editor',
  bucket: 'saveDraft',
  input: collectionInput,
  targetType: 'content',
  targetId: (input) => enLaAuditoria(input.collection, input.idioma),
  handler: async (input, session) => {
    const definition = collectionDefinition(input.collection);
    // La colección tiene que estar declarada en la config. Sin esta comprobación, se podrían
    // crear filas de un `type` que ningún formulario sabe editar ni ninguna vista mostrar:
    // basura invisible que solo se ve mirando la tabla. Y el idioma, por lo mismo.
    if (definition === null) return fail('NOT_FOUND');

    const locale = columnaDeIdiomaOpcional(input.idioma);
    if (locale === null) return idiomaDesconocido();

    const db = getDb();

    return db.transaction(async (tx) => {
      // El siguiente hueco al final.
      //
      // **Dos creaciones simultáneas pueden empatar en la misma posición.** Lo digo en vez de
      // insinuar que está cubierto: estar dentro de una transacción no impide que dos
      // lecturas vean el mismo máximo, y un `SELECT ... FOR UPDATE` sobre la última fila
      // tampoco lo arregla —bloquea filas existentes, no protege de una fila que otra
      // transacción **inserta**, que es justo el caso—. Lo comprobé escribiendo el bloqueo y
      // viendo que el test seguía dando lo mismo.
      //
      // PENDIENTE(#122): nada que arreglar aquí; queda como deuda aceptada en
      // docs/PENDIENTES.md. Cubrirlo de verdad exige un bloqueo consultivo o el nivel
      // `SERIALIZABLE`. No sale a cuenta: el daño de un empate es que dos elementos creados
      // en el mismo milisegundo salgan en el orden que decida el desempate por clave en vez
      // de por creación. El orden sigue siendo **determinista** —hay un test que lo fija— y
      // el editor los arrastra. Poner maquinaria de concurrencia para eso sería pagar
      // complejidad permanente por un detalle cosmético.
      //
      // El máximo es **de la lista de este idioma** (ADR-1101): cada idioma ordena la suya, y
      // contando las dos el primer testimonio en inglés nacería en la posición siete.
      const [ultimo] = await tx
        .select({ max: sql<number | null>`max(${contentEntries.sortOrder})` })
        .from(contentEntries)
        .where(and(eq(contentEntries.type, input.collection), eq(contentEntries.locale, locale)));

      // El borrador inicial es el resultado de aplicar los `default` sobre un objeto vacío,
      // con el esquema laxo, que es el que admite ausencias. Mismo criterio que el seed de
      // singletons (SPEC §5.1).
      const inicial = buildObjectSchema(definition.schema, 'draft').safeParse({});
      if (!inicial.success) {
        // Solo se llega aquí si un `default` de `cms.config.ts` no pasa su propio esquema. Es
        // un fallo del desarrollador y tiene que verse, no enterrarse en un borrador vacío.
        throw new Error(
          `Los valores por defecto de '${input.collection}' no pasan su propio esquema laxo. ` +
            `Revisa cms.config.ts. Detalle: ${inicial.error.message}`
        );
      }

      const key = newItemKey(input.collection);

      const [creada] = await tx
        .insert(contentEntries)
        .values({
          key,
          locale,
          type: input.collection,
          draft: inicial.data as Record<string, unknown>,
          published: null,
          status: 'draft',
          sortOrder: (ultimo?.max ?? -1) + 1,
          version: 0,
          updatedBy: session.userId,
        })
        .returning({ key: contentEntries.key, sortOrder: contentEntries.sortOrder });

      return ok({ key: creada!.key, sortOrder: creada!.sortOrder });
    });
  },
  auditMeta: (output) => ({ key: output.key }),
});

export const deleteItem = defineAction({
  name: 'content.deleteItem',
  // `admin` (ADR-1300, T-S-17). SPEC §5.3 decía `editor` y la pantalla le escondía el botón al
  // editor: la restricción vivía solo en la interfaz, y cualquier editor podía llamar a esta
  // action a mano y borrar un elemento publicado con todas sus revisiones. Igual que borrar una
  // imagen: quita contenido que puede estar en la web y no tiene deshacer.
  role: 'admin',
  bucket: 'admin',
  input: z.object({ key: z.string().min(1).max(200), idioma: idiomaInput }),
  targetType: 'content',
  targetId: (input) => enLaAuditoria(input.key, input.idioma),
  handler: async (input, session) => {
    const locale = columnaDeIdiomaOpcional(input.idioma);
    if (locale === null) return idiomaDesconocido();

    const db = getDb();

    const result = await db.transaction(async (tx) => {
      // Con el idioma en la condición, un elemento de la lista española no se puede borrar
      // desde la pantalla de la inglesa aunque alguien mande su clave a mano (T-ID-15).
      const [row] = await tx
        .select({ type: contentEntries.type })
        .from(contentEntries)
        .where(deLaEntrada(input.key, locale))
        .limit(1)
        .for('update');

      if (row === undefined) return fail('NOT_FOUND');

      // **Solo elementos de colección.** Un singleton no se borra: es una sección fija de la
      // landing, y sin su fila la lectura devolvería valores vacíos para siempre sin que
      // nadie pudiera recrearla desde el panel.
      if (collectionDefinition(row.type) === null) {
        return fail(
          'CONFLICT',
          'Esta sección es fija y no se puede eliminar. Puedes vaciar su contenido.'
        );
      }

      // Las revisiones se borran **en la misma transacción**. `revisions.entryKey` es texto
      // sin clave foránea, así que nadie las arrastra solas: quedarían apuntando a una
      // entrada que ya no existe, invisibles desde el panel —que las lista por entrada— y
      // sin forma de volver a verlas ni de borrarlas. Contenido fantasma creciendo en la
      // base de datos.
      await tx
        .delete(revisions)
        .where(and(eq(revisions.entryKey, input.key), eq(revisions.locale, locale)));
      await tx.delete(contentEntries).where(deLaEntrada(input.key, locale));

      return ok({ key: input.key, collection: row.type });
    });

    // Fuera de la transacción y solo si se borró: el elemento podía estar publicado, así que
    // la landing tiene que dejar de mostrarlo. Invalidar antes del commit repoblaría el caché
    // con el elemento todavía presente.
    if (result.ok) {
      revalidateTag(contentTag(result.data.collection));

      // Hacia fuera se avisa de **la colección**, no del elemento: lo que la web puede volver a
      // pedir es la lista, y el elemento ya no está en ella. Ese es justo el dato que el aviso
      // tiene que dar — sin él, una web que cachea seguiría enseñando lo borrado.
      avisar(
        'content.deleted',
        [{ key: result.data.collection, tipo: 'coleccion', idioma: codigoDeColumna(locale) }],
        session
      );
    }

    return result;
  },
});

export const reorderItems = defineAction({
  name: 'content.reorderItems',
  role: 'editor',
  bucket: 'saveDraft',
  input: z.object({
    collection: z.string().min(1).max(100),
    orderedKeys: z.array(z.string().min(1).max(200)).max(500),
    idioma: idiomaInput,
  }),
  targetType: 'content',
  targetId: (input) => enLaAuditoria(input.collection, input.idioma),
  handler: async (input, session) => {
    if (collectionDefinition(input.collection) === null) return fail('NOT_FOUND');

    const locale = columnaDeIdiomaOpcional(input.idioma);
    if (locale === null) return idiomaDesconocido();

    // Claves repetidas dejarían elementos sin posición asignada y otros con dos. Se rechaza
    // antes de tocar nada.
    if (new Set(input.orderedKeys).size !== input.orderedKeys.length) {
      return fail('CONFLICT', 'La lista trae elementos repetidos. Vuelve a cargar la página.');
    }

    const db = getDb();

    const result = await db.transaction(async (tx) => {
      // La lista de **este idioma**: una clave de la lista española en la inglesa es una clave
      // que no es de esta lista, y se rechaza como tal (T-ID-14).
      const actuales = await tx
        .select({ key: contentEntries.key })
        .from(contentEntries)
        .where(and(eq(contentEntries.type, input.collection), eq(contentEntries.locale, locale)))
        .for('update');

      const existentes = new Set(actuales.map((row) => row.key));

      // Una clave que no es de esta colección: se rechaza entero y no se toca nada. Aceptar
      // las buenas e ignorar las malas dejaría el orden a medias sin decirlo.
      if (input.orderedKeys.some((key) => !existentes.has(key))) return fail('NOT_FOUND');

      // Y la lista tiene que estar **completa**. Si falta alguna —porque otra persona creó un
      // elemento mientras esta arrastraba— reasignar solo las enviadas dejaría a la nueva
      // empatada con otra, y el orden de un empate lo decide el desempate por clave, que es
      // aleatorio para el editor.
      if (input.orderedKeys.length !== actuales.length) {
        return fail(
          'CONFLICT',
          'La lista ha cambiado mientras la reordenabas. Vuelve a cargar la página.'
        );
      }

      for (const [posicion, key] of input.orderedKeys.entries()) {
        await tx
          .update(contentEntries)
          .set({ sortOrder: posicion })
          .where(deLaEntrada(key, locale));
      }

      return ok({ collection: input.collection, count: input.orderedKeys.length });
    });

    // SPEC §5.3: "revalida el tag de la colección". Fuera de la transacción y solo si salió
    // bien, como en `publish`.
    if (result.ok) {
      revalidateTag(contentTag(input.collection));

      // Reordenar cambia lo que devuelve `GET /api/content/:coleccion` —el orden es parte de la
      // respuesta— aunque no cambie ni un texto. Una web que cachea la lista se quedaría con el
      // orden viejo, que es un cambio invisible para quien lo hizo: en el panel se ve movido.
      avisar(
        'content.reordered',
        [{ key: input.collection, tipo: 'coleccion', idioma: codigoDeColumna(locale) }],
        session
      );
    }

    return result;
  },
});
