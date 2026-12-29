# Guía del desarrollador

> **Estado: completo.** Incluye los tres pasos para montar UnoCMS sobre una landing nueva.
>
> La meta de `SPEC.md` §11.6 es que un desarrollador externo lo consiga en **menos de una
> hora**, y ahí hay algo que decir: esa meta **no la puedo verificar yo**. Escribí la guía y
> escribí el proyecto de ejemplo, así que conozco cada paso implícito porque los puse. Lo que
> sí afirmo es que la guía no se salta ninguno. Está anotado en `PROGRESS.md`.

## Levantar el proyecto en local

Requisitos: **Node ≥ 22** (el repositorio usa 24, ver `.nvmrc`) y **pnpm 10**.

```sh
git clone https://github.com/KthArg/uno-cms.git
cd uno-cms
pnpm install
cp .env.example .env.local   # y rellénalo; ver los comentarios del propio fichero
pnpm dev                     # http://localhost:3000
```

Necesitas además un Postgres. Con Docker:

```sh
docker run -d --name unocms-db -p 5432:5432   -e POSTGRES_USER=unocms -e POSTGRES_PASSWORD=unocms -e POSTGRES_DB=unocms postgres:16
pnpm db:migrate
```

La primera vez, entra en `/setup` con el `SETUP_TOKEN` que hayas puesto en `.env.local` para
crear tu cuenta. No hay usuario por defecto, nunca (§7.3).

### Las imágenes, sin cuenta de Vercel

No hace falta ninguna. Si dejas `BLOB_READ_WRITE_TOKEN` vacío, las subidas se guardan en
`.uploads/` —ignorado por git— y el panel funciona entero (ADR-700).

Dos cosas que conviene saber:

- **Se apaga solo en cuanto pones un token**, y **nunca se enciende en producción**. Un almacén
  en disco desplegado en serverless aceptaría el fichero y lo perdería, que es peor que fallar.
- **Lo que subas en local no existe en un despliegue.** Las filas apuntan a `/api/media/local/…`,
  una ruta que allí no responde. Son tus imágenes de prueba, no un almacén que se migre.

## Comandos

| Comando                             | Qué hace                                                                                                                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm dev`                          | Servidor de desarrollo. `PORT=3100 pnpm dev` si el 3000 está ocupado                                                                                                     |
| `pnpm build`                        | Build de producción. **También es el guard de seguridad** de la frontera servidor/cliente: falla si algo de `cms/{core,db,auth,security}` alcanza el cliente             |
| `pnpm typecheck`                    | `next typegen` y luego `tsc --noEmit`                                                                                                                                    |
| `pnpm lint`                         | ESLint con `--max-warnings=0`                                                                                                                                            |
| `pnpm format` / `pnpm format:check` | Prettier                                                                                                                                                                 |
| `pnpm test:unit`                    | Vitest, proyecto `unit`, con tests de tipos                                                                                                                              |
| `pnpm test:integration`             | Vitest contra Postgres. **Sin `DATABASE_URL` se salta con aviso**, no falla                                                                                              |
| `pnpm test:e2e`                     | Playwright contra el build de producción. Antes: `pnpm exec playwright install chromium`                                                                                 |
| `pnpm test:humo`                    | Playwright contra un **despliegue de verdad**. Necesita `HUMO_URL`, `HUMO_EMAIL` y `HUMO_PASSWORD`; sin ellas se salta. Escribe en ese sitio: sube una imagen y la borra |
| `pnpm test:coverage`                | Cobertura. El umbral de SPEC §11.4 solo se aplica con `COVERAGE_ENFORCE=1`                                                                                               |

## Antes de subir una rama

`ci` ejecuta seis comprobaciones y cualquiera de ellas bloquea el merge. Ejecutarlas en
local cuesta menos que esperar al pipeline:

```sh
pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build
DATABASE_URL=postgres://unocms:unocms@localhost:5432/unocms_test pnpm test:integration
pnpm test:e2e
```

`pnpm typecheck` es el que más fácil se olvida, porque `pnpm test:unit` también comprueba
tipos — **pero solo los de los ficheros de test**. Un error de tipos en `cms/` pasa los
tests unitarios y rompe CI.

## Cómo trabaja este repositorio

- **`SPEC.md` manda.** Ante ambigüedad, gana la spec. Cuando la spec calla, se decide y se
  escribe un ADR en [`DECISIONS.md`](DECISIONS.md). Cuando la spec **se contradice**, se
  abre un issue `spec-question` y no se resuelve en silencio.
- **Un documento de fase por hito** en [`specs/`](specs/), con los casos de prueba que
  definen "hecho" **antes** de escribir el código.
- **Una rama por issue, un PR por rama.** `main` está protegida: sin `ci` en verde no entra
  nada, ni siendo dueño del repositorio.
- **Cada PR lleva una auto-revisión escrita** con hallazgos reales y sus correcciones. No
  es teatro: en M0, 8 de 9 PR cambiaron por ella. Los límites de esta práctica están en
  ADR-104.

## Reglas de seguridad que el linter hace cumplir

No son recomendaciones; rompen el build (SPEC §7.1):

- **`dangerouslySetInnerHTML` está prohibido en todo el proyecto**, sin allowlist. El
  richtext se renderiza como elementos de React desde una allowlist de nodos, así que nunca
  se construye una cadena de HTML (ADR-107, issue #19).
- **`sql.raw` está prohibido.** Drizzle parametriza con `sql` etiquetado. ESLint no puede
  distinguir una constante de la entrada del usuario, así que se prohíbe entero.
- **`cms/core`, `cms/db`, `cms/auth` y `cms/security` importan `server-only`** en su primera
  línea. La excepción `// isomorphic: <motivo>` existe, exige motivo escrito, y `cms/preview`
  es el único árbol exento por diseño (ADR-106).

## Montar UnoCMS sobre una landing nueva

Son **tres pasos** y ninguno toca `cms/`. Si en algún momento necesitas modificar algo de ahí
dentro para que tu landing funcione, eso es un fallo de este contrato — abre un issue.

### 1. Describe tu contenido en `cms.config.ts`

Es el único fichero que se edita para modelar el contenido. De aquí salen **solos** los
formularios del panel, la validación, los tipos que consumen tus componentes y el estado
inicial.

```ts
export default defineConfig({
  siteName: 'Mi empresa',

  // Secciones fijas: exactamente una de cada.
  singletons: {
    hero: s.object(
      {
        title: s.text({ label: 'Título principal', max: 120, required: true }),
        subtitle: s.text({ label: 'Subtítulo', max: 300, multiline: true }),
        image: s.image({ label: 'Imagen de fondo' }),
      },
      // El nombre que ve quien edita. Sin él, los avisos dirían "en hero".
      { label: 'Portada' }
    ),
  },

  // Listas ordenables: N elementos.
  collections: {
    testimonials: {
      label: 'Testimonios',
      titleField: 'author', // qué se enseña en la lista del panel
      schema: s.object({
        author: s.text({ label: 'Nombre', required: true }),
        quote: s.text({ label: 'Testimonio', required: true, multiline: true }),
      }),
    },
  },
});
```

Los tipos de campo son `s.text`, `s.richtext`, `s.number`, `s.boolean`, `s.select`, `s.link`,
`s.image`, `s.color` y `s.object`.

**Cambiar un campo aquí no exige migración.** El contenido vive como JSONB validado por
esquema (ADR-003), y lo que se guardó con un esquema anterior se lee tolerando lo que ya no
encaja en vez de tumbar el sitio (ADR-404).

### 2. Escribe tus secciones con `useContent`

```tsx
'use client';

import { useContent } from '@/cms/preview/useContent';

export function Hero() {
  const hero = useContent('hero');

  if (!hero.title) return null; // una instalación recién desplegada no tiene contenido

  return (
    <section data-cms-key="hero">
      <h1>{hero.title}</h1>
      {hero.subtitle && <p>{hero.subtitle}</p>}
    </section>
  );
}
```

Tres cosas que no son opcionales:

- **`data-cms-key`** con la clave de la sección. Es lo que permite a la vista previa
  desplazarse a lo que se está editando; sin él, una landing larga se abre siempre por arriba.
  Si algo sale en varios sitios, ponlo en todos: ver «Que la vista previa vaya a lo que se edita».
- **`'use client'`** si consumes el contexto. No es porque el componente pida datos —no pide
  ninguno— sino porque lee de React. El contenido ya viaja dentro del árbol que manda el
  servidor.
- **Tolerar el contenido vacío.** El primer día no hay nada publicado, y la página tiene que
  renderizarse igual.

Para una colección, `useCollection('testimonials')` devuelve la lista en su orden. Para un
campo `richtext`, `<RichText value={…} className="…" />` — que emite elementos de React y
**nunca** una cadena de HTML (ADR-107), y al que le pones tú las clases, porque el estilo es de
tu proyecto.

**El mismo componente sirve en producción y en la vista previa.** No sabe en cuál está, y esa
es toda la gracia: en producción lee valores serializados por el servidor y en `/preview` lee
un contexto que se actualiza mientras alguien teclea.

### 3. Compón tu página

```tsx
import { getCollection, getContent } from '@/cms/core/content';
import { StaticContentProvider } from '@/cms/preview/ContentContext';

export const dynamic = 'force-dynamic'; // ver ADR-502

export default async function Landing() {
  const [hero, testimonials] = await Promise.all([
    getContent('hero'),
    getCollection('testimonials'),
  ]);

  return (
    <StaticContentProvider value={{ hero, testimonials }}>
      <main>
        <Hero />
        <Testimonials />
      </main>
    </StaticContentProvider>
  );
}
```

Las lecturas van por `getContent` y `getCollection`, que llevan caché con el tag que invalida
`publish`. **El visitante no consulta la base de datos** cuando el caché está caliente (§8).

Y si añades secciones, acuérdate de `app/preview/page.tsx`: monta las mismas, con el proveedor
de vista previa. Es el único sitio donde la lista de secciones aparece dos veces.

**Si tu web lleva fuente propia, guárdala en el repositorio** y úsala con `next/font/local`.
`next/font/google` la descarga en cada construcción, y si Google contesta algo raro el despliegue se
cae (ADR-1800). `app/fuente.ts` es un ejemplo.

### 4. Si tu web habla más de un idioma

Declara los idiomas en `cms.config.ts`. **El primero es el de por defecto**:

```ts
export default defineConfig({
  siteName: 'Mi Empresa',
  idiomas: [
    { codigo: 'es', nombre: 'Español' },
    { codigo: 'en', nombre: 'English' },
  ],
  // …
});
```

Con eso, cada idioma se alimenta por separado: su borrador, su publicación, su historial y sus
listas (spec 17, ADR-1101). En el panel aparece un selector de idioma en la cabecera, y cada
pantalla dice en cuál estás. La landing de ejemplo sirve el de por defecto en `/` y los demás en
`/<codigo>`; si compones tu página a mano, pasa el código a las lecturas:

```tsx
const hero = await getContent('hero', 'en');
const faqs = await getCollection('faqs', 'en');
```

Tres cosas que conviene saber antes de que te sorprendan:

- **No hay fallback.** Lo que no está publicado en inglés sale vacío en inglés, no en español.
  En el panel lo verás como «Sin publicar todavía».
- **Los campos no se comparten entre idiomas.** Para no volver a elegir las imágenes al traducir,
  en una sección fija de otro idioma tienes «Rellenar desde Español», que copia el borrador sin
  publicar nada.
- **Sin `idiomas`, no cambia nada.** Un sitio que no lo declara tiene uno, `es`, y ni selector ni
  rutas nuevas.

### Lo que obtienes sin escribir nada más

Panel con autoguardado, publicación con bloqueo optimista, historial con "volver a una versión
anterior", biblioteca de imágenes, gestión de personas con invitaciones, ajustes del sitio y la
vista previa en vivo.

### Que la vista previa vaya a lo que se edita

Vale igual para una landing de este repositorio y para una web de fuera (spec 21). Son atributos en
tu HTML, y solo el primero es necesario:

```html
<header data-cms-key="hero" data-cms-name="Portada">…</header>

<section data-cms-key="faqs">
  <div data-cms-item="0">…</div>
  <div data-cms-item="1">…</div>
</section>

<footer data-cms-key="contacto hero" data-cms-name="Pie de página">…</footer>
```

- **`data-cms-key`**: la clave que sale ahí. Se puede repetir en varios sitios, y un sitio puede
  llevar varias claves separadas por espacios. Con dos sitios o más, el panel enseña un selector
  para ir de uno a otro.
- **`data-cms-name`**: cómo se llama ese sitio en el selector. Sin él se usa el `aria-label` o el
  primer encabezado, y si no hay, «Parte 1», «Parte 2».
- **`data-cms-item`**: en una lista, la posición del elemento **en la lista que te entregó el
  CMS**, empezando por cero. Si la pintas filtrada o en otro orden, pon la posición original. Sin
  él, la vista previa va al principio de la sección.

Si tienes una cabecera fija que tapa el principio de una sección, ponle `scroll-margin-top` a la
sección. Y un elemento con `display: contents` no cuenta como sitio, porque no ocupa ninguno.

## Alimentar una web que vive fuera de este repositorio

Esto es ADR-701 y su spec es [`docs/specs/08-vista-previa-remota.md`](specs/08-vista-previa-remota.md).
Sigue siendo **un CMS por web**: lo único que cambia es que la web puede estar en otro sitio.

**No es la opción recomendada si puedes evitarla.** Con la landing en este repositorio, la vista
previa funciona sin que nadie configure nada y sin que ningún borrador salga de la aplicación.
Todo lo de abajo existe porque a veces no se puede.

### 0. Decláralo en `cms.config.ts`

```ts
export default defineConfig({
  siteName: 'Mi web',
  webExterna: true,
  // …
});
```

Con eso, la raíz de este despliegue deja de servir la landing de ejemplo: lleva a `/setup` mientras
no esté configurado y al panel después, y el sitemap no anuncia nada (spec 18, ADR-1200). **No
depende de ninguna variable de entorno**, así que funciona aunque todavía no hayas puesto la vista
previa de abajo. Sin declararlo, la raíz solo lleva al panel si la vista previa remota está bien
puesta, y mientras no lo esté sirve en el dominio del panel la landing de ejemplo con tu contenido
dentro.

### 1. Dos variables de entorno en el CMS

```sh
PREVIEW_ORIGINS=https://mi-web.com     # quién puede leer borradores; orígenes exactos, por comas
PREVIEW_URL=https://mi-web.com/es/     # a dónde apunta el iframe del panel; esta sí puede llevar ruta
```

**Sin `PREVIEW_ORIGINS` no existe nada de esto**: la ruta de borradores responde 404, la CSP no
cambia y el panel sigue enseñando la vista previa de siempre.

Tres cosas que ahorran un rato:

- Son **orígenes**, no direcciones: protocolo, host y puerto, sin ruta. `https://mi-web.com/es`
  no vale.
- Si una sola entrada está mal escrita, **se descarta la lista entera** y la fase queda apagada.
  Es a propósito: media configuración funcionando y la otra media callada es peor.
- El origen de `PREVIEW_URL` tiene que estar en `PREVIEW_ORIGINS`. Si no, se ignora — nuestra
  propia CSP bloquearía el iframe y verías una vista previa en blanco sin más pista que la
  consola.

### 2. Un cliente en tu web

```js
if (new URLSearchParams(location.search).has('unocms_preview')) {
  const { conectar } = await import('https://mi-cms.com/preview-cliente.js');

  conectar(
    (contenido) => {
      // Tu web decide qué hacer. `contenido` trae el borrador de la sección que se está
      // editando y lo publicado de todo lo demás, con la misma forma que devuelve tu API.
      pintar(contenido);
    },
    {
      alFallar: (motivo) => {
        // 'sin-token' | 'sin-acceso' | 'sin-red'. Genérico a propósito: el CMS responde 404 a
        // todo lo que rechaza y no dice por qué, así que aquí tampoco se adivina.
        console.warn('vista previa no disponible:', motivo);
      },
    }
  );
}
```

Lo que fija este contrato:

1. **Quien visite tu web en producción no descarga nada nuestro.** El `import()` solo ocurre con
   el parámetro puesto, y ese parámetro solo lo pone el panel.
2. **No repintamos tu web.** Te entregamos el contenido y te avisamos cuando cambia; qué hacer
   con eso lo decides tú. Cualquier otra cosa sería adivinar tu arquitectura. Lo único que movemos
   es el desplazamiento, para enseñar lo que se edita.
3. **Es JavaScript a secas.** No hay que instalar nada ni usar ningún framework.

`conectar` devuelve una función para desconectar, por si desmontas la vista.

### 3. Lo publicado se pide desde tu servidor, no desde el navegador

**Esto es lo que más tiempo hace perder, y es contraintuitivo.**

`GET /api/content/:key` —la ruta de lo publicado— **no manda cabeceras CORS**, y es deliberado:
es la ruta pública de siempre y al abrir la vista previa remota no se le añadió nada. Así que un
`fetch` a esa ruta desde el navegador de quien visita tu web **falla**, con un `Failed to fetch`
que no explica nada.

Lo desconcertante es que **la vista previa sí funciona desde el navegador**: esa otra ruta sí
manda CORS, con tu origen exacto y un token. O sea que **lo complicado va y lo sencillo no**.

Qué significa para ti, según cómo esté hecha tu web:

| Cómo está hecha                                                                     | ¿Funciona?                                |
| ----------------------------------------------------------------------------------- | ----------------------------------------- |
| Next, Astro, Nuxt, Remix, WordPress, Hugo… — el contenido lo pide **su servidor**   | **Sí, sin tocar nada.** Es la mayoría     |
| Una SPA o un HTML estático que pide el contenido **desde el navegador** con `fetch` | **No.** El navegador bloquea la respuesta |

Si estás en el segundo caso, la salida es pequeña: que tu web tenga un punto propio —una función
serverless, una ruta de tu backend— que pida el contenido y se lo pase a tu JavaScript.

Hay un ejemplo completo y desplegable en [`examples/web-remota/`](../examples/web-remota/), con
tests que lo sostienen.

**Con varios idiomas**, pide el que quieras con `?idioma=`: `/api/content/hero?idioma=en`. La
respuesta lleva siempre el campo `idioma` con el que te ha servido, y un idioma que el CMS no
declara responde 400 `idioma_desconocido`. El aviso al publicar dice en qué idioma cambió cada
clave, pero los `tags` son los de siempre: si no te interesan los idiomas, puedes ignorarlo.

### 4. Lo que tienes que tocar en TU configuración, y es lo que más falla

Si tu web tiene su propia CSP —y debería—, el navegador va a bloquear esto y el mensaje aparecerá
en tu consola, no en la nuestra:

```
script-src  ... https://mi-cms.com    # para poder importar el cliente
connect-src ... https://mi-cms.com    # para poder pedir los borradores
```

No podemos comprobarlo desde aquí ni arreglarlo por ti. Lo que sí podemos es que salga escrito
antes de que te pase.

### 5. El aviso al publicar, para que tu web pueda cachear

Esto es la spec 16 y los ADR de la serie 1000. **Es opcional y va aparte de todo lo anterior**:
la vista previa remota funciona sin esto, y esto funciona sin la vista previa remota.

Sin aviso, tu web solo tiene dos opciones y las dos son malas: no cachear —una petición al CMS
por visita— o cachear un rato fijo, y entonces publicar parece no hacer nada durante ese rato.
El aviso es lo que permite la tercera: **cachear y revalidar solo cuando te avisan**.

#### Dos variables más en el CMS

```sh
WEBHOOK_URL=https://mi-web.com/api/unocms   # a dónde va el POST
WEBHOOK_SECRET=...32 caracteres o más...
```

**Las dos o ninguna**: con una sola puesta, la fase queda apagada y se dice por consola.
`WEBHOOK_URL` tiene que ser `https` salvo en el bucle local. Y `WEBHOOK_SECRET` **no puede ser
tu `APP_SECRET`**: este se lo vas a dar a tu web, y aquel firma los tokens que crean el primer
administrador (ADR-1001).

#### Lo que recibe tu web

Un `POST` con `Content-Type: application/json`, estas cabeceras:

| Cabecera          | Contenido                                   |
| ----------------- | ------------------------------------------- |
| `X-UnoCMS-Evento` | El evento, repetido fuera del cuerpo        |
| `X-UnoCMS-Id`     | Único por aviso. **El reintento lo repite** |
| `X-UnoCMS-Ts`     | Milisegundos desde la época                 |
| `X-UnoCMS-Firma`  | `sha256=<hex>`                              |

y este cuerpo:

```json
{
  "id": "e2a1…",
  "evento": "content.published",
  "ts": 1757404800123,
  "claves": [
    { "key": "testimonials.a1b2", "tipo": "item", "coleccion": "testimonials", "idioma": "es" }
  ],
  "tags": ["content:testimonials"]
}
```

Los eventos que existen, y qué puede decir cada uno de verdad:

| `evento`            | Cuándo                  | `tags`                | Extra                      |
| ------------------- | ----------------------- | --------------------- | -------------------------- |
| `content.published` | Publicar (una o «todo») | `content:<clave>`     |                            |
| `content.deleted`   | Borrar un elemento      | `content:<coleccion>` |                            |
| `content.reordered` | Reordenar una colección | `content:<coleccion>` |                            |
| `settings.updated`  | Cambiar ajustes o SEO   | `settings`            | Pídelos en `/api/settings` |
| `media.uploaded`    | Subir una imagen        | **ninguno**           | `datos.url`                |
| `media.deleted`     | Borrar una imagen       | **ninguno**           | `datos.url`, la que se fue |

**Los de medios van sin `tags` a propósito.** Subir una imagen no cambia ni una respuesta de la
API pública —nada la referencia hasta que alguien la use y publique, y eso ya manda
`content.published`—. Si solo revalidas contenido, ignóralos y no pierdes nada. Si cacheas los
bytes de las imágenes, `media.deleted` es el único aviso de que una URL dejó de servir.

**Usa `tags`, no `claves`.** `tags` es la lista ya elevada a **lo que puedes pedir**: un elemento
de colección aporta el tag de su colección, porque `/api/content/testimonials.a1b2` responde 404.
`claves` está para registrar y para decidir con detalle, no para construir direcciones.

La firma es `HMAC-SHA256(WEBHOOK_SECRET, "<ts>.<cuerpo crudo>")` en hexadecimal. **Sobre el cuerpo
crudo**: si lo analizas y lo vuelves a serializar antes de verificar, no va a cuadrar.

> **Decide con los campos del cuerpo, no con las cabeceras.** `X-UnoCMS-Evento` y `X-UnoCMS-Id`
> están **fuera de la firma** —que cubre `ts` y cuerpo—, así que alterarlas por el camino no
> invalida nada. Van ahí por comodidad de quien enruta o registra sin analizar el cuerpo, y para
> nada más. Si descartas duplicados por el `id` de la cabecera, se te puede forzar a reprocesar.
>
> `ts` es la excepción y sí es de fiar: va dentro de lo firmado, y por eso tu ventana anti-replay
> funciona.

#### Y lo que más tiempo hace perder, otra vez

**Al volver a pedir, añade `?v=<ts del aviso>`.**

`GET /api/content/:key` responde con `s-maxage=60`, y eso lo sirve la CDN que hay delante del
CMS. Si obedeces el aviso y pides sin más, puedes recibir la copia de hasta un minuto antes y
concluir que el aviso no funciona. Una query distinta es una entrada de caché distinta; la ruta
ignora el parámetro, así que la respuesta es la misma.

```js
const respuesta = await fetch(`${CMS_URL}/api/content/hero?v=${aviso.ts}`);
```

#### Lo que este contrato NO promete, dicho antes de que te pase

- **No hay entrega garantizada.** Un intento y un reintento; si tu web está caída los dos, ese
  cambio no se avisa nunca y te quedas con lo viejo hasta la siguiente publicación.
- **No hay orden.** Dos publicaciones seguidas pueden llegar al revés. No hace daño: volver a
  pedir con `?v=` trae el dato de ahora, aplíquense en el orden que sea.
- **Puede llegar dos veces.** Por eso hay `id`: descarta el repetido en vez de revalidar otra vez.
- **Un 4xx tuyo no se reintenta.** Si rechazas el aviso, entendemos que tu configuración está mal
  y que repetirlo no la arregla.

#### Lo que tienes que hacer tú, y no podemos comprobar

- **Verifica la firma en tiempo constante** (`crypto.timingSafeEqual`), no con `===`.
- **Rechaza un `ts` viejo.** Cinco minutos de ventana es razonable. Sin eso, quien capture un
  aviso lo puede reenviar cuando quiera.
- Si no verificas nada, tu endpoint es un amplificador: cualquiera te obliga a repedirlo todo.

Hay un receptor completo y desplegable en [`examples/web-remota/`](../examples/web-remota/), con
tests: `lib/aviso.js` verifica y `lib/almacen.js` decide qué se vuelve a pedir.

> **Dos cosas de ese ejemplo que hay que leer antes de copiarlo**, y están en su README:
>
> - **Su almacén es memoria del proceso**, y en serverless hay más de uno. Enseña la forma del
>   contrato, no el almacenamiento. En Next, la pieza que lo sustituye es `revalidateTag(tag)` con
>   los `tags` del aviso, que ya vienen con ese formato.
> - **El receptor usa la firma Web (`Request`/`Response`) de Vercel y no la de Node**, porque es la
>   única que da el cuerpo crudo. Con `(req, res)`, Vercel entrega el JSON ya analizado y la firma
>   no se puede verificar: `JSON.stringify` no promete reproducir el mismo texto.

#### Los ajustes también se pueden pedir

`GET /api/settings` devuelve `{ site, seo }` con los valores efectivos, con las mismas reglas que
la ruta de contenido: pública, sin CORS, y con la misma cabecera de caché.

Existe desde #284 **porque el aviso manda `settings.updated`**, y avisar de algo que no se puede
pedir es un aviso vacío. No devuelve `setup_completed` y nunca lo hará: eso diría si el bootstrap
sigue abierto.

### Lo que NO se lleva la web remota

- **La landing de este repositorio**, que sigue en el código aunque no la uses. Con
  `webExterna: true` deja de servirse en `/`, que lleva al panel (spec 18). Sin declararlo, se
  sigue sirviendo hasta que la vista previa remota esté bien puesta.

### Los tests, en una web que ya no es la de ejemplo

Los de `unit`, `ui` e `integration` no hay que tocarlos: usan el modelo de `tests/ejemplo/`, no el
tuyo (spec 23). Si escribes uno que necesite el tuyo, `tests/ejemplo/README.md` dice cómo. Los e2e van contra tu web, y los que dependen del contenido de ejemplo están en
`DEL_EJEMPLO` (`tests/e2e/support/del-ejemplo.ts`): ponlo en `testIgnore`, en `playwright.config.ts`,
y escribe al menos un recorrido tuyo que edite, publique y mire la vista previa.

### Los tests e2e de la landing, que tendrás que adaptar

La suite e2e de este repositorio prueba la landing de ejemplo: que `/` se pinte sin errores, sus
cabeceras de seguridad, que publicar cambie lo que enseña, `/<idioma>`. Con `webExterna: true` esa
landing no se sirve, y esos tests **fallan a propósito**, con un mensaje que lo dice: pasan por
`tests/e2e/support/landing.ts`, que comprueba que `/` respondió ella misma con un 200 y no una
redirección (#336). Antes de eso, una parte pasaba en vacío mirando la pantalla de login.

Lo que hay que hacer con cada uno es probar **lo que tu despliegue sí sirve**:

| Lo que probaba                           | Lo que se prueba con la web fuera                                                                                                              |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Que `/` pinta la landing                 | Que `/` y `/<idioma>` dan 307 a `/admin`, y no se pinta ninguna sección                                                                        |
| Las cabeceras de la landing              | Las mismas, sobre el 307 de `/`: con `request.get('/', { maxRedirects: 0 })` y comprobando el 307, **no** con `pedirLanding`, que exige un 200 |
| Que publicar cambia la landing (T-K-2)   | Que publicar cambia `GET /api/content/:key`, que es lo que lee tu web                                                                          |
| Que `/<idioma>` enseña su idioma         | Que `GET /api/content/:key?idioma=…` devuelve el suyo                                                                                          |
| Que el sitemap anuncia `/` y sus idiomas | Que el sitemap está vacío; los idiomas los anuncia el sitemap de tu web                                                                        |

Una diferencia que cambia lo que demuestra T-K-2: la ruta pública lee la base **sin**
`unstable_cache`, así que contra ella el test ya no prueba la invalidación por tag de la landing,
solo que lo publicado es lo servido. El caché que sí tiene tu web lo refresca el aviso al publicar
(sección 5), que tiene su propio e2e.

### Qué esperar de la vista previa remota, con sus límites

- El token dura **quince minutos** y el panel lo renueva solo mientras la pestaña esté abierta.
  Si la renovación falla, el panel lo dice y ofrece recargar; no se queda enseñando contenido
  viejo como si estuviera al día.
- Si navegas **dentro** del iframe a otra página de tu web, el parámetro `unocms_preview` no
  viaja solo: esa página ya no será una vista previa. Propágalo tú si lo necesitas.
- **Solo se ve la página de `PREVIEW_URL`.** Algo que sale únicamente en otra —el texto de una
  entrada de blog en `/blog/…`— no se puede enseñar, y el panel dice que no hay sitio marcado.
- **El caso «CMS desplegado, web en local» está verificado** (#255): empotrar
  `http://localhost` desde una página `https` **no produce aviso de contenido mixto**, porque el
  bucle local no cuenta como tal. Se midió con un proxy `https` y un certificado propio, y con un
  control que sí avisa —el mismo servidor por su IP de red— para saber que el mecanismo estaba
  activo. Está contado en [`PROGRESS.md`](PROGRESS.md).

### Y con React

No hay hook, y es deliberado: sería azúcar sobre estas seis líneas y habría que probarlo con un
consumidor que todavía no existe.

```jsx
useEffect(() => {
  if (!new URLSearchParams(location.search).has('unocms_preview')) return;

  let desconectar;
  void import('https://mi-cms.com/preview-cliente.js').then(({ conectar }) => {
    desconectar = conectar(setContenido);
  });

  return () => desconectar?.();
}, []);
```

## Que una copia se actualice sola

Una copia de este repositorio puede traer lo nuevo de uno-cms cada día, probarlo con su propia CI y
desplegarlo si pasa (spec 22, ADR-1700). Está apagado hasta que se enciende en cada una.

**1. Pon la copia al día a mano, la primera vez**, para que tenga `actualizar.yml`. En la copia, en
una rama:

```sh
git fetch https://github.com/KthArg/uno-cms.git main:refs/remotes/producto/main
git show refs/remotes/producto/main:scripts/traer-lo-nuevo.mjs > ../traer-lo-nuevo.mjs
node ../traer-lo-nuevo.mjs --de refs/remotes/producto/main
```

Si dice `choca`, esos ficheros se mezclan a mano. Si dice `sin-historia`, la copia salió del botón de
Vercel y no comparte commits con uno-cms: hace falta un primer
`git merge --allow-unrelated-histories`, y después ya funciona.

**2. Enciéndelo.** Con `gh` y permiso de administración en la copia:

```sh
ssh-keygen -t ed25519 -N '' -C actualizacion-uno-cms -f clave
gh repo deploy-key add clave.pub --repo DUEÑO/COPIA --title 'Actualización de uno-cms' --allow-write
gh secret set CLAVE_DE_ACTUALIZACION --repo DUEÑO/COPIA < clave
gh variable set ACTUALIZACION_AUTOMATICA --repo DUEÑO/COPIA --body si
rm clave clave.pub
```

La clave escribe en ese repositorio y en ninguno más. Para apagarlo, borra la variable.

**3. Pruébalo** sin esperar a mañana: `gh workflow run actualizar.yml --repo DUEÑO/COPIA`.

Si `main` de la copia está protegida, la clave tiene que estar entre las excepciones de la regla, o
GitHub rechazará el paso final.

**Para que no choque**, no toques `cms/` en una copia: el cambio va en uno-cms y vuelve solo. Lo tuyo
es la landing, `cms.config.ts`, tus semillas y tus tests.

## Añadir un tipo de campo nuevo

Se toca `cms/core/config.ts` (el constructor y su tipo), `cms/core/schema-gen.ts` (cómo se
valida, laxo y estricto) y `cms/ui/fields/` (cómo se edita). El `switch` del formulario es
exhaustivo a propósito: si olvidas el componente, **no compila**.

## Modelo de datos

Dos tablas para el contenido: `content_entries` —con `draft` y `published` separados, que es
lo que permite escribir a medias sin que lo vea nadie— y `revisions`, con un máximo de veinte
por entrada **y por idioma**. Las dos llevan `locale`, donde la cadena vacía es el idioma por
defecto y no su código (ADR-1100): nunca la escribas a mano, usa `cms/core/idiomas.ts`. Las
migraciones se generan con `pnpm db:generate` y se aplican con `pnpm db:migrate`.

Cambiar `cms.config.ts` **no** genera migraciones: el contenido es JSONB.

## La suite de humo en CI (#279)

`.github/workflows/humo.yml` lanza `pnpm test:humo` cada vez que Vercel termina un despliegue de
producción del proyecto **`uno-cms-pruebas`**, una vez por semana y a mano. Ese proyecto existe
solo para esto: el repositorio no tiene despliegue propio, cada cliente despliega su fork. Tiene
su propia base Neon y su propio almacén Blob, así que la suite no toca nada de nadie.

Lo que necesita, y dónde vive:

| Qué                | Dónde                                           | Por qué ahí                                                                            |
| ------------------ | ----------------------------------------------- | -------------------------------------------------------------------------------------- |
| `HUMO_URL`         | Variable del repositorio (Settings → Variables) | No es secreta, y es lo que impide que la suite apunte a otro sitio                     |
| `HUMO_EMAIL`       | Secreto del repositorio                         | La cuenta con la que entra en `uno-cms-pruebas`                                        |
| `HUMO_PASSWORD`    | Secreto del repositorio                         | Ídem                                                                                   |
| `HUMO_TOTP_SECRET` | Secreto del repositorio                         | El secreto de 2FA de esa cuenta (spec 20). Se ve en texto al darla de alta, bajo el QR |

Sin el correo y la contraseña la suite se salta avisando y el job sale en verde: es el estado de un fork
que no ha montado el suyo. En un fork, el job no corre nunca contra nada, porque el nombre del
entorno que filtra es el de este proyecto.
