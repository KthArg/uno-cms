// isomorphic-por-ubicación: `cms/preview/` es el único árbol de `cms/` que llega al cliente
// (ADR-106), así que no lleva `server-only` como el resto.

/**
 * El protocolo entre el panel y el iframe de la vista previa (SPEC §6.1, pasos 3–5; §6.2).
 *
 * Está en su propio módulo, sin componentes, porque lo usan **los dos lados**: quien envía
 * (`PreviewFrame`, en el panel) y quien recibe (`PreviewProvider`, dentro del iframe). Tener el
 * contrato escrito una vez es lo que impide que uno mande `cms:update` y el otro escuche
 * `cms-update`, que es la clase de fallo que solo se ve ejecutándolo.
 */

/** El cambio que manda el panel en cada tecleo. */
export interface MensajeDeCambio {
  readonly type: 'cms:update';
  /** La entrada que se está editando. El iframe solo acepta la que autoriza su token. */
  readonly key: string;
  readonly data: unknown;
  /** Orden de emisión. Ver `esMasReciente`. */
  readonly seq: number;
}

/**
 * El relevo del token de vista previa remota (spec 08 §4.2, ADR-701).
 *
 * ## Por qué el token viaja por aquí y no recargando el iframe
 *
 * Porque recargar es lo que el contrato prohíbe: quien edita perdería la posición del `scroll`,
 * el estado de la web de destino y vería un parpadeo cada quince minutos. El canal que ya
 * existe entre las dos ventanas sirve para esto sin tocar nada.
 *
 * ## Y por qué el token puede ir en un mensaje sin más
 *
 * Porque el `postMessage` va con **origen explícito** al de `PREVIEW_URL`, así que el navegador
 * solo lo entrega si en el iframe hay exactamente esa web. Mandarlo con `'*'` sería regalarle
 * una credencial a quien sea que haya acabado ahí dentro, y ese es el motivo por el que en este
 * proyecto no hay ningún `'*'` — ahora también por este.
 */
export interface MensajeDeToken {
  readonly type: 'cms:token';
  readonly token: string;
  /** Cuánto vive el nuevo, en segundos. Lo dice el servidor al emitirlo. */
  readonly vidaEnSegundos: number;
}

/** Lo que pide el selector del panel: enséñame otro de los sitios donde sale esto (spec 21). */
export interface MensajeDeIrA {
  readonly type: 'cms:go-to';
  readonly indice: number;
}

/** En qué sitios de la página sale lo que se edita, y en cuál se está (spec 21 §3.3). */
export interface MensajeDeLugares {
  readonly type: 'cms:places';
  /** Un nombre por sitio. Vacío si la web no le ha puesto ninguno. */
  readonly nombres: readonly string[];
  readonly actual: number;
}

/** Lo que manda el iframe de vuelta (SPEC §6.1 paso 5). */
export type MensajeDelIframe = { readonly type: 'cms:ready' } | MensajeDeLugares;

/** Los botones que caben sin que el selector se coma la vista previa. */
export const MAXIMO_DE_LUGARES = 12;

/**
 * Cada cuánto se manda como mucho, en milisegundos.
 *
 * El número es de `SPEC.md` §6.1 y se respeta tal cual. Cambiarlo sería una desviación con su
 * ADR, no un número distinto y sin comentario.
 */
export const THROTTLE_MS = 150;

/**
 * Si un mensaje llega en orden.
 *
 * `postMessage` no promete orden de entrega entre dos ventanas, y el throttle hace que se
 * manden ráfagas. Sin esta comprobación, dos mensajes que se cruzan dejan la vista previa
 * enseñando **lo que se escribió antes** — y quien mira ve su texto retroceder solo.
 *
 * Se compara con `>` y no con `>=`: repetir el mismo `seq` es reenviar, y aplicar dos veces el
 * mismo estado no aporta nada.
 */
export function esMasReciente(seq: number, ultimoAplicado: number): boolean {
  return Number.isFinite(seq) && seq > ultimoAplicado;
}

/**
 * Comprueba la **forma** de un mensaje entrante.
 *
 * ## Qué comprueba y qué no, dicho con precisión
 *
 * `SPEC.md` §6.1 paso 4 pide validar el payload "con el schema laxo". El esquema laxo se genera
 * desde `cms.config.ts`, y toda esa maquinaria —`config`, `schema-gen`, `richtext`— es
 * `server-only` por §7.1. Llevarla al navegador para validar aquí sería mover la frontera de
 * seguridad entera por una comprobación.
 *
 * Lo que se hace en su lugar:
 *
 * 1. **La forma del sobre** se comprueba aquí: tipo, clave, `seq` numérico y `data` que sea un
 *    objeto o una lista.
 * 2. **Qué clave se acepta** lo decide el proveedor, y solo acepta la que autoriza su token
 *    (ADR-501). Un mensaje para otra sección se ignora aunque venga bien formado.
 * 3. **Qué campos tienen sentido** lo comprueban los propios hooks y componentes, que ya
 *    toleran cualquier forma sin romperse (#112), y sobre todo `<RichText>`, que emite
 *    elementos de React y no puede inyectar markup venga lo que venga (ADR-107).
 *
 * Lo que se pierde respecto al esquema laxo completo es cazar **nuestros propios errores** —un
 * campo con el nombre mal escrito llegaría y se ignoraría en silencio—, no una vía de ataque:
 * el peor mensaje posible cambia lo que se ve en un iframe que solo mira quien lo abrió, no se
 * guarda en ningún sitio y no puede pintar markup.
 */
export function esMensajeDeCambio(valor: unknown): valor is MensajeDeCambio {
  if (typeof valor !== 'object' || valor === null) return false;

  const mensaje = valor as Partial<MensajeDeCambio>;

  if (mensaje.type !== 'cms:update') return false;
  if (typeof mensaje.key !== 'string' || mensaje.key === '') return false;
  if (typeof mensaje.seq !== 'number') return false;

  // `data` tiene que ser algo que un componente pueda consumir: un objeto para una sección o
  // una lista para una colección. Una cadena o un número entrarían al contexto y harían que
  // `useContent` devolviera vacío — lo mismo que ignorarlo, pero después.
  return typeof mensaje.data === 'object' && mensaje.data !== null;
}

/**
 * La forma de un relevo de token.
 *
 * Se comprueba igual de estrictamente que un cambio, y por más motivo: esto entra en la
 * siguiente petición que haga el cliente remoto. Un `token` que no sea una cadena no vale, y un
 * `vidaEnSegundos` que no sea un número finito tampoco — si entrara un `NaN`, el cliente no
 * podría saber nunca cuándo caduca (es el mismo agujero que se tapó en `estadoDelTokenRemoto`).
 */
export function esMensajeDeToken(valor: unknown): valor is MensajeDeToken {
  if (typeof valor !== 'object' || valor === null) return false;

  const mensaje = valor as Partial<MensajeDeToken>;

  if (mensaje.type !== 'cms:token') return false;
  if (typeof mensaje.token !== 'string' || mensaje.token === '') return false;

  return typeof mensaje.vidaEnSegundos === 'number' && Number.isFinite(mensaje.vidaEnSegundos);
}

export function esMensajeDeIrA(valor: unknown): valor is MensajeDeIrA {
  if (typeof valor !== 'object' || valor === null) return false;

  const mensaje = valor as Partial<MensajeDeIrA>;
  return mensaje.type === 'cms:go-to' && typeof mensaje.indice === 'number';
}

/**
 * La forma del aviso de lugares. Lo manda **la web de destino**, que no es código nuestro: los
 * nombres acaban en botones del panel, así que tienen que ser cadenas y no cualquier cosa.
 */
export function esMensajeDeLugares(valor: unknown): valor is MensajeDeLugares {
  if (typeof valor !== 'object' || valor === null) return false;

  const mensaje = valor as Partial<MensajeDeLugares>;
  return (
    mensaje.type === 'cms:places' &&
    typeof mensaje.actual === 'number' &&
    Array.isArray(mensaje.nombres) &&
    mensaje.nombres.every((nombre) => typeof nombre === 'string')
  );
}
