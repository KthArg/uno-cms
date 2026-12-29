# Decisiones de arquitectura (ADR)

Registro de las decisiones **no cubiertas por `SPEC.md`**. Las decisiones que sí están en
la spec viven allí (`SPEC.md` §1, ADR-001…ADR-007) y no se duplican aquí.

Formato: contexto (por qué hubo que decidir) → decisión → consecuencias (incluido lo malo).
Numeración: ADR-1xx para M0, ADR-2xx para M1, y así sucesivamente.

---

## ADR-100 — Fijar Next.js 15, no la mayor siguiente

**Contexto.** `SPEC.md` §2 dice "Next.js 15 (App Router, React 19, Server Actions)". En el
momento de escribir esto ya existe una mayor posterior de Next disponible en npm.

**Decisión.** Se fija `next@15.5.x`. La spec nombra la mayor de forma explícita y la regla
de proceso dice que ante ambigüedad manda la spec; aquí no hay ni ambigüedad.

**Consecuencias.** El proyecto arranca con una mayor que no es la última. A cambio, todo el
material de referencia del que parte la spec (App Router de Next 15, comportamiento de
`unstable_cache`, `revalidateTag`, Server Actions) coincide con lo implementado. Subir de
mayor es un trabajo propio, con su ADR y su PR, y no se hace dentro del MVP.

---

## ADR-101 — TypeScript 5.9

**Contexto.** `SPEC.md` §2 exige "TypeScript estricto (`strict: true`,
`noUncheckedIndexedAccess`)" sin fijar versión. Existe una mayor de TypeScript posterior a
la serie 5.

**Decisión.** `typescript@5.9.x`.

**Consecuencias.** Es la serie con la que `eslint-config-next` 15, `typescript-eslint` y
`vitest --typecheck` están probados. Se renuncia a las mejoras de la mayor siguiente;
ninguna es necesaria para el MVP. Riesgo asumido: en algún momento habrá que migrar.

---

## ADR-102 — Vitest 3.2

**Contexto.** `SPEC.md` §2 dice "Vitest" sin versión. Hay una mayor posterior.

**Decisión.** `vitest@3.2.x` con `@vitest/coverage-v8` de la misma serie, usando la API de
`projects` para separar `unit` de `integration`.

**Consecuencias.** `projects`, `--typecheck` y los umbrales de cobertura por glob que
exige `SPEC.md` §11.4 están disponibles y estables en 3.2. Se evita estrenar una mayor en
la pieza que sostiene el criterio de aceptación de cobertura.

---

## ADR-103 — ESLint 9 con flat config

**Contexto.** `SPEC.md` §2 pide "ESLint (config next + security)". `eslint-config-next` de
la serie 15 declara compatibilidad con ESLint 8 y 9; existe una mayor posterior de ESLint
que ese paquete todavía no soporta.

**Decisión.** `eslint@9.x` con `eslint.config.mjs` (flat config).

**Consecuencias.** Compatibilidad garantizada con el config oficial de Next. Flat config es
el formato que ESLint mantendrá a futuro, así que la migración posterior es menor.

---

## ADR-104 — Auto-revisión sin aprobación formal

**Contexto.** La regla de proceso 2 exige, tras abrir cada PR, cambiar de rol a revisor,
dejar los hallazgos como comentarios de review reales, corregirlos y "solo entonces
aprobar y mergear". GitHub **rechaza** que el autor de un PR lo apruebe
(`Can not approve your own pull request`). El repositorio tiene un único actor.

**Decisión.** La auto-revisión se materializa como:

1. `gh pr review --comment` con los hallazgos reales sobre el diff completo, incluida la
   pasada por el checklist de `SPEC.md` §7.1.
2. Commits de corrección sobre la misma rama, referenciados en el hilo.
3. Un comentario final que declara la revisión cerrada y enumera lo que queda como riesgo
   conocido.
4. `required_approving_review_count: 0` en la protección de rama.

**Consecuencias.** El requisito literal de "aprobación" no se cumple porque es imposible
con un solo actor; lo que sí se cumple —y es lo que aporta valor— es que cada PR tiene una
pasada de revisión escrita y trazable. **Brecha residual honesta:** no existe un segundo
par de ojos. Ningún hallazgo se descubre por contraste con otra persona.

---

## ADR-105 — `enforce_admins: true` en la protección de `main`

> **Este ADR sustituye a su primera versión, que decidía `enforce_admins: false`.** La
> decisión original era incorrecta y el caso de prueba T-08-1 lo demostró. Se conserva el
> razonamiento fallido porque explica por qué se llegó a él.

**Contexto.** El repositorio tiene un único mantenedor, que además es admin. Con
`enforce_admins: false`, las reglas de protección (PR obligatorio, check `ci`, conversación
resuelta, historial lineal) quedan activas para cualquiera **menos** para él.

El razonamiento inicial fue: si alguna vez se exigieran aprobaciones y solo hay una
persona, `enforce_admins: true` dejaría el repositorio en bloqueo total, porque nadie puede
aprobar su propio PR. Se prefirió dejar la puerta abierta.

**Lo que pasó al ejecutar T-08-1.** Con `enforce_admins: false`, un `git push origin main`
directo **entró sin resistencia**. No fue una brecha teórica: quedó un commit vacío en el
historial de `main`, y para quitarlo hubo que habilitar force-push temporalmente
—`allow_force_pushes: false` sí se aplica a los admins, a diferencia del requisito de PR—.
El primer intento serio de saltarse la barrera la atravesó, y no a propósito: fue el propio
test el que la cruzó.

El razonamiento inicial tenía además un error de hecho: el bloqueo total que temía requiere
`required_approving_review_count > 0`, y ese valor es **0** (ADR-104). Se estaba protegiendo
contra una configuración que no existe, a costa de anular la protección que sí existe.

**Decisión.** `enforce_admins: true`. Ni siquiera el mantenedor puede hacer push directo a
`main`; todo pasa por PR con `ci` en verde.

La configuración completa vive versionada en
[`.github/branch-protection.json`](../.github/branch-protection.json), de modo que es
auditable en el repositorio y reaplicable con un solo comando, en vez de ser un ajuste
invisible en la interfaz de GitHub.

**Consecuencias.**

- La protección pasa de ser una barrera de proceso a un control técnico real. T-08-1
  verificado: `GH006: Protected branch update failed`.
- **Riesgo asumido:** si el pipeline se rompiera por una causa ajena (por ejemplo, la
  retirada de Node 20 en los runners, que ya afecta a `pnpm/action-setup@v4`), no se podría
  mergear nada hasta arreglarlo. La salida sería desactivar la protección temporalmente
  —cosa que un admin sí puede hacer, porque `enforce_admins` restringe las operaciones de
  git, no la edición de la configuración—. Es una salida deliberada y con fricción, que es
  justo lo que se quiere.
- **Brecha residual, ahora sí la única:** un admin puede desactivar la protección, hacer lo
  que quiera y volver a activarla. Ningún ajuste de GitHub lo impide en un repositorio de
  un solo dueño. La diferencia con la situación anterior es que ahora saltársela exige tres
  actos deliberados y deja rastro en el registro de auditoría del repositorio, en lugar de
  ocurrir con un `git push` distraído.

---

## ADR-106 — `RichText` vive en `cms/preview/`, no en `cms/ui/`

**Contexto.** `SPEC.md` §6.3 introduce `<RichText value={...} />` como parte del contrato
con los componentes de la **landing**: convierte el JSON de ProseMirror a HTML pasando
siempre por `sanitize.ts`. Pero `SPEC.md` §3 no le asigna ubicación en el árbol, y la
decisión no es cosmética por dos razones:

1. La regla de ESLint que prohíbe `dangerouslySetInnerHTML` fuera de una allowlist
   (§7.1) necesita una ruta literal, y esa regla se implementa en el issue #4.
2. Si `RichText` cayera en `cms/ui/` —el árbol del panel— los componentes públicos de la
   landing importarían desde el árbol del panel, lo que choca con `SPEC.md` §8: "el
   visitante jamás descarga código del panel".

**Decisión.** `cms/preview/RichText.tsx`.

`cms/preview/` ya alberga `useContent.ts`, que tiene exactamente la misma naturaleza:
código de cliente, isomorfo, consumido por los componentes de la landing tanto en
producción como en la vista previa. `RichText` pertenece a ese conjunto. La alternativa
—crear un `cms/render/`— resolvía lo mismo pero inventaba un directorio que `SPEC.md` §3
no contempla, y la regla es no desviarse del árbol de la spec sin necesidad.

**Consecuencias.** El nombre del directorio queda algo desafortunado: `cms/preview/`
contiene código que también corre en producción. Se asume a cambio de no tocar el árbol de
la spec. Consecuencia operativa: `cms/preview/` es el único árbol de `cms/` que **no**
lleva `server-only`, y así queda anotado en el documento de fase §3.3 y §3.5. Que
`RichText` pueda ser isomorfo sin violar §7.1 depende de ADR-107.

---

## ADR-107 — El richtext se renderiza como elementos de React, nunca como cadena de HTML

**Contexto.** Registrado en detalle en el issue #19 (`spec-question`). En resumen, tres
afirmaciones de `SPEC.md` son incompatibles: §6.3 dice que `RichText` sanea "siempre" con
`sanitize.ts`; §7.1 obliga a que `cms/security/` sea `server-only`; y §6.1 exige que en
`/preview` el contenido tecleado se renderice **en el cliente**, sin red ni BD. Un
componente de cliente no puede llamar a un módulo server-only.

Se descartaron dos salidas: hacer `sanitize.ts` isomorfo (viola §7.1 de frente) y no
sanear en la preview (un XSS en la preview es un XSS same-origin con la sesión del editor).

**Decisión.** El renderizador recorre el JSON de ProseMirror y emite **elementos de
React** según la allowlist de nodos y marcas de §6.3 (`p`, `strong`, `em`,
`a[href http/https/mailto]`, `ul`, `ol`, `li`, `h2`–`h4`, `blockquote`); lo que no está en
la allowlist se descarta. Nunca se construye una cadena de HTML, así que no se usa
`dangerouslySetInnerHTML` en ninguna parte del proyecto.

`cms/security/sanitize.ts` sigue existiendo y sigue siendo server-only: su trabajo es
sanear el **JSON al guardar** (podar nodos y marcas fuera de allowlist, validar el
protocolo de los `href` contra `javascript:`), que es lo que §7.1 llama "sanitización
server-side en save".

**Consecuencias.**

- La exigencia de §7.1 de sanear "en save Y en render" se cumple con una garantía más
  fuerte: en render no se sanea una cadena, es que no hay cadena que sanear. React escapa
  el texto por defecto y no queda ningún punto de inyección de markup.
- **Desviación de §2:** `rehype-sanitize` deja de ser necesario y no se instala, porque no
  hay "HTML derivado" sobre el que operar. Es la única desviación del stack que introduce
  esta decisión.
- **Efecto en M0:** la regla de ESLint del issue #4 prohíbe `dangerouslySetInnerHTML` sin
  allowlist. Es más estricta que el criterio de aceptación original del issue, no más laxa.
- **Pendiente de verificación:** que la salida C se sostenga en la práctica no se sabrá
  hasta implementar el renderizador en M5. El issue #19 queda abierto hasta entonces.
- **Actualización:** M5 se cerró y el renderizador existe; **#19 está cerrado**. La salida C se
  sostuvo: no hay ningún `dangerouslySetInnerHTML` en el árbol y la regla de ESLint que lo
  prohíbe sigue en pie. Se deja el párrafo de arriba sin tocar, porque el valor de un ADR está en
  poder contrastar lo que se decidió con lo que pasó.

---

## ADR-200 — Driver de base de datos según el destino

**Contexto.** Registrado en detalle en el issue #43 (`spec-question`). ADR-002 fija
`@neondatabase/serverless` (HTTP) con un motivo real: en serverless, un driver TCP abriría
una conexión por invocación y agotaría el free tier de Neon. `SPEC.md` §11.4 exige tests de
integración contra Postgres efímero. El driver HTTP de Neon no habla con un `postgres:16`
en un runner: no son el mismo protocolo.

Se descartaron: usar `node-postgres` en todas partes (rompe el motivo de ADR-002) y montar
el proxy HTTP de Neon en CI (una imagen de terceros en el camino crítico de todos los PR,
imposible de arreglar desde este proyecto si se rompe).

**Decisión.** `cms/db/index.ts` selecciona el driver y expone **el mismo tipo** de Drizzle
hacia arriba. La selección es explícita —variable de entorno `DB_DRIVER` con valores
`neon` y `pg`— y la detección por host solo actúa como valor por defecto cuando no se
declara. Adivinar el driver sin poder forzarlo sería frágil justo donde no conviene.

> **Corregido tras el issue #53.** La primera versión de este ADR decía "Neon **HTTP** en
> producción", siguiendo el paréntesis de ADR-002. Estaba mal: el driver HTTP de Neon **no
> soporta transacciones** —cada consulta va en una petición independiente, así que no hay
> sesión donde abrir un `BEGIN` ni donde sostener un `FOR UPDATE`— y `SPEC.md` §4 exige que
> toda mutación corra en transacción con bloqueo de fila para serializar publicaciones
> concurrentes.
>
> La rama de producción usa el `Pool` del mismo paquete sobre **WebSocket**
> (`drizzle-orm/neon-serverless`), que sí soporta transacciones interactivas. Sigue siendo
> el paquete que ADR-002 nombra y sigue pensado para serverless, pero **la palabra "HTTP"
> de ADR-002 deja de ser cierta**, y con ella su "sin pool que agotar": vuelve a haber un
> pool que vigilar en producción. Es el precio de cumplir §4.
>
> Efecto lateral bueno: la rama de test y la de producción pasan a ser más parecidas, lo
> que estrecha —sin cerrarla— la brecha que este mismo ADR declara abajo.

Esto no es un rodeo a ADR-002: es la costura que ADR-002 ya describía cuando decía
"detrás de una interfaz `db/` para no acoplar".

**Consecuencias.**

- El esquema, las consultas y las acciones no saben qué driver hay debajo.
- **`typecheck` NO detecta divergencias entre drivers.** La primera implementación declaraba
  la unión de ambos tipos con ese argumento, y no funcionaba: TypeScript no resuelve una
  llamada sobre la unión de dos firmas, así que `onConflictDoNothing({ … })` fallaba con
  "Expected 0 arguments". Y el argumento tampoco se sostenía, porque lo que la unión
  detectaba era divergencia de nombres de clase, no de capacidades. Se declara un solo tipo
  y una conversión acotada. Lo que protege de una divergencia real es el despliegue de
  verificación de M6, no el compilador.
- **Brecha residual honesta:** los tests de integración ejercitan esquema, consultas y
  migraciones, pero **no el driver de producción**. Un fallo específico del driver HTTP de
  Neon no lo atraparía CI. Lo cubre el despliegue de verificación de M6, no los tests, y
  por eso el issue #43 queda abierto hasta entonces.
- **Actualización: #43 está cerrado.** La rama de Neon **sí** está ejercitada por
  `pnpm test:humo`, que corre contra un despliegue de verdad —entra, sube una imagen, la relee y
  la borra— todo a través del driver de producción. La brecha que queda no es de cobertura sino de
  automatización: esa suite hay que lanzarla a mano, y eso vive en `PENDIENTES.md`.
- Una dependencia más (`pg`), solo en desarrollo y test.

---

## ADR-201 — Unicidad de email por índice sobre `lower(email)`, sin `citext`

**Contexto.** `SPEC.md` §4 comenta, junto a la columna `email`, "citext en migración; unique
lower(email)". Las dos cosas a la vez son redundantes: `citext` es un tipo que ignora
mayúsculas, y un índice único sobre `lower(email)` consigue lo mismo sin cambiar el tipo.

**Decisión.** Solo el índice único sobre `lower(email)`, sobre una columna `text`. Las
consultas de búsqueda por email comparan también por `lower()`.

**Consecuencias.** No se depende de que la extensión `citext` esté disponible ni instalada
en el Postgres de destino, cosa que no controlamos en un despliegue auto-hospedado. A
cambio, cualquier consulta que busque por email debe acordarse de usar `lower()`: si alguien
lo olvida, la consulta no fallará, simplemente no encontrará al usuario. Es un fallo
silencioso, y por eso el acceso por email se concentrará en una única función en `cms/auth/`
en M2 en lugar de repartirse por el código.

---

## ADR-202 — Regla de presencia: `required`, `default` y opcionalidad

**Contexto.** `SPEC.md` §5.1 usa `required: true` en unos campos y `default: true` en otro,
y §5.1 exige derivar dos esquemas Zod —laxo para guardar borradores, estricto para
publicar— más los tipos TypeScript. Qué significa cada combinación no está escrito.

**Decisión.** Una sola regla, de la que se derivan tipos y ambos esquemas:

| Declaración      | Tipo TS          | Laxo (borrador)      | Estricto (publicar)        |
| ---------------- | ---------------- | -------------------- | -------------------------- |
| `required: true` | `V`              | opcional             | obligatorio y **no vacío** |
| `default: x`     | `V`              | opcional, se rellena | opcional, se rellena       |
| ninguno          | `V \| undefined` | opcional             | opcional                   |

"No vacío" es más que "presente" **para los tipos que llevan contenido**: una cadena de
espacios no cuenta, un `RichTextDoc` sin texto tampoco, y una imagen sin `url` tampoco. Un
editor que teclea un espacio en el título y publica no debería pasar la puerta.

Para `boolean` y `number`, en cambio, **presente es suficiente**. `false` y `0` son valores
legítimos, y aplicarles una comprobación de veracidad haría imposible publicar un booleano
obligatorio en `false` o una valoración de `0`. La tabla completa por tipo está en el
documento de fase §3.2; se detalla ahí y no aquí porque es donde la va a leer quien
implemente.

`required` junto a `default` se **rechaza** al construir la config, con un mensaje que
nombra el campo: la combinación no tiene sentido —el default satisface siempre el
requisito— y aceptarla en silencio dejaría al desarrollador creyendo que ha marcado algo
como obligatorio cuando no lo ha hecho.

**Consecuencias.** El tipo que ve la landing (`Content<K>`) refleja el esquema **estricto**,
porque la landing solo lee contenido publicado y publicado implica estricto superado. El
borrador tiene su propio tipo (`Draft<K>`), con todo opcional. Son dos tipos distintos a
propósito: confundirlos es cómo se acaba renderizando `undefined` en producción.

---

## ADR-203 — Los estados se garantizan con `CHECK`, no solo con el `enum` de Drizzle

**Contexto.** Registrado en el issue #48 (`spec-question`). ADR-003 afirma que "la BD
garantiza integridad estructural (claves, **estados**, versiones)". `SPEC.md` §4 escribe
esos estados como `text('role', { enum: ['admin', 'editor'] })`, y el `enum` de `text()` en
Drizzle es **solo de TypeScript**: no genera tipo enum de Postgres ni restricción alguna.

No es una sospecha: al escribir T-40-6 comprobé que Postgres acepta sin rechistar un
`role = 'superadmin'` y un `status = 'publicado'`, y que `pg_constraint` sobre `users` solo
devolvía la clave primaria.

Importa porque `role` decide quién invita usuarios, cambia roles y toca ajustes
(`SPEC.md` §5.3), y §7.1 lista la escalada de privilegios entre las amenazas. Un rol
desconocido no falla de forma ruidosa: se comporta como el `else` de cada comprobación, que
según cómo esté escrito el código puede ser inocuo o desastroso.

Se descartó `pgEnum`, que sería más fuerte pero cambia la declaración de §4 y convierte
añadir un valor en una migración incómoda (`ALTER TYPE ... ADD VALUE` no admite borrar
valores y arrastra restricciones transaccionales).

**Decisión.** La columna se queda como la escribe §4 —`text(..., { enum })`, que aporta el
tipo— y se le añade una restricción `CHECK` que aporta la garantía. drizzle-kit la genera y
la versiona en la migración como cualquier otro cambio.

**Consecuencias.**

- La lista de valores queda escrita **dos veces** en el mismo fichero: en el `enum` y en el
  literal del `CHECK`. Derivar una de otra exigiría `sql.raw`, que este proyecto prohíbe por
  regla de lint (§7.1), y saltarse esa regla para ahorrar una duplicación de dos palabras
  sería un mal cambio.
- La divergencia entre ambas la detecta un test de integración que lee
  `pg_get_constraintdef` y lo compara con las constantes de TypeScript, en los dos sentidos.
  Es una garantía por test y no por construcción; se dice tal cual.
- Un valor nuevo exige tocar tres sitios (constante, `CHECK`, migración). Es fricción
  deliberada sobre la columna que decide los permisos.

---

## ADR-300 — Parámetros de Argon2id

**Contexto.** ADR-004 fija Argon2id "con parámetros OWASP" sin dar números. Los parámetros
son la diferencia entre un hash que cuesta atacar y uno que no, así que dejarlos al criterio
del momento es dejarlos sin decidir.

**Decisión.** `m = 19456` KiB (19 MiB), `t = 2`, `p = 1`, en una constante única de
`cms/auth/passwords.ts`.

Es el perfil de memoria moderada que recomienda OWASP para Argon2id. Se elige sobre los
perfiles de más memoria porque el destino de despliegue es una función serverless de Vercel
con límite de memoria, y un `hash` que agote la memoria de la función convierte el login en
un error 500 — o sea, en una denegación de servicio autoinfligida en el peor momento posible.

**Consecuencias.**

- Subir los parámetros más adelante es fácil y no invalida los hashes existentes: la cadena
  de Argon2 lleva sus propios parámetros dentro, así que los antiguos se siguen verificando.
  **Bajarlos exige un ADR nuevo.**
- No se implementa rehash progresivo al iniciar sesión. Es lo correcto cuando se suben los
  parámetros, y hoy no hay parámetros antiguos que migrar. Queda anotado para cuando los
  haya.
- 19 MiB por verificación limita cuántos logins concurrentes caben en una función. Es un
  coste consciente: el objetivo es precisamente que verificar sea caro.

---

## ADR-301 — Columna `password_version` para invalidar sesiones

**Contexto.** `SPEC.md` §7.1, "Robo de sesión", exige "invalidación al cambiar contraseña
(claim `pwdV`)". Un JWT es autónomo por definición: el servidor no guarda estado de sesión,
así que no hay nada que borrar cuando alguien cambia su contraseña. Sin un contador contra
el que comparar, las sesiones robadas siguen vivas hasta que expiren, y cambiar la contraseña
—que es lo que hace cualquiera al sospechar que le han entrado— no sirve de nada.

`SPEC.md` §4 no contempla la columna que hace falta.

**Decisión.** Se añade `password_version integer not null default 0` a `users`, con su
migración. El JWT lleva el valor en el claim `pwdV`; cada petición autenticada lo compara con
el de la fila. `changePassword` lo incrementa.

**Consecuencias.**

- **Cada petición autenticada lee la fila del usuario.** Eso contradice en parte la ventaja
  del JWT autónomo y añade una consulta por petición al panel. Se acepta: el panel no está
  en el camino crítico de rendimiento —la landing pública no autentica nada (§8)— y la
  alternativa es que cambiar la contraseña no expulse a nadie.
- Es una desviación de `SPEC.md` §4, que es la tabla de referencia del esquema. Queda
  anotada también en el documento de fase.
- Si la lectura por petición resultara cara en M4, la salida es cachearla por unos segundos,
  no quitarla: una ventana de segundos es aceptable, una de siete días no.

---

## ADR-302 — Política de contraseñas sin exigencias de composición

**Contexto.** `SPEC.md` §5.3 pide, para `changePassword`: "≥ 12 chars, chequeo contra lista
de comunes". No menciona mayúsculas, dígitos ni símbolos.

**Decisión.** Se implementa exactamente eso y **no se añaden** exigencias de composición.

No es pereza: las guías actuales (NIST SP 800-63B entre ellas) las desaconsejan
explícitamente, porque empujan a patrones predecibles —la mayúscula al principio, el número
y el símbolo al final— que reducen el espacio de búsqueda real en vez de ampliarlo. La
longitud y el rechazo de contraseñas conocidas hacen más trabajo que cualquier regla de
composición.

**Consecuencias.**

- Alguien puede elegir `abcdefghijklm`: doce caracteres, no está en la lista de comunes, y
  es mala. La lista embebida acota el problema pero no lo cierra. Un medidor de entropía
  sería mejor y es post-MVP.
- La lista embebida es finita y envejece. Actualizarla es trabajo manual, y no hacerlo no
  produce ningún síntoma visible. Es una deuda silenciosa y por eso se escribe aquí.

---

## ADR-303 — Degradación del rate limit sin Upstash

**Contexto.** `SPEC.md` §2 admite "@upstash/ratelimit + Vercel KV (opcional) con fallback
in-memory" y exige "degradación documentada". Esto es esa documentación.

**Decisión.** Con `KV_REST_API_URL` definida, el contador es distribuido. Sin ella, vive en
memoria del proceso.

**Consecuencias, dichas sin adornos.**

- En serverless, **cada instancia tiene su propio contador**. Con N instancias vivas, el
  límite efectivo de "5 intentos por 15 minutos" pasa a ser 5 × N. Un atacante que genere
  carga suficiente para que Vercel escale multiplica su presupuesto de intentos, y no
  necesita saber que lo está haciendo.
- **Por eso el rate limit no es la defensa principal contra la fuerza bruta.** La defensa es
  el lockout incremental de §7.1, que vive en la base de datos: es común a todas las
  instancias, sobrevive a los reinicios y no se puede diluir escalando. El rate limit
  protege del ruido; el lockout, del ataque.
- La degradación **se anuncia en el arranque**, una vez, en los logs. Una degradación de
  seguridad silenciosa es peor que no tener la protección, porque quien despliega cree que
  la tiene.

> **Ampliación al implementarlo (#57).** El backend distribuido **no se implementa en M2**,
> y queda registrado en el issue #65 en vez de darse por hecho. El motivo: no hay ninguna
> instancia de Upstash contra la que ejercitarlo, ni en local ni en CI, así que sería código
> de seguridad sin un solo test **en el módulo que decide cuántas veces se puede intentar
> adivinar una contraseña**.
>
> Su modo de fallo es peor que no tenerlo: una integración mal hecha —una clave mal formada,
> un error de red tratado como "permitido"— dejaría de aplicar el límite y el sistema
> seguiría pareciendo protegido. La degradación en memoria, en cambio, es conocida, está
> medida y avisa de sí misma.
>
> Lo que sí queda: la interfaz `RateLimiter`, de modo que añadir el backend es implementarla
> sin tocar a quien la consume.

---

## ADR-400 — Las actions devuelven un resultado, no lanzan

**Contexto.** `SPEC.md` §5.3 dice que "los errores se devuelven como `{ ok: false, code, message }` con mensajes genéricos". No dice qué pasa con las excepciones que nadie previó.

Y es la parte que importa: una excepción no capturada dentro de una Server Action se convierte en un error genérico de Next que el panel no puede explicar. El editor ve "algo ha fallado" sin saber si su texto se guardó, y en un CMS con autosave esa duda es peor que el fallo.

**Decisión.** Un envoltorio único captura todo y devuelve `{ ok: false, code: 'INTERNAL' }`. El detalle del error va al log del servidor y **nunca a la respuesta**.

Catálogo de códigos, con lo que revela cada uno:

| Código                                      | Revela                                                              |
| ------------------------------------------- | ------------------------------------------------------------------- |
| `UNAUTHORIZED`, `RATE_LIMITED`, `INTERNAL`  | Nada                                                                |
| `FORBIDDEN`                                 | Que la operación existe. Aceptable: quien lo recibe ya tiene sesión |
| `NOT_FOUND`                                 | Deliberadamente ambiguo entre "no existe" y "no tienes permiso"     |
| `VALIDATION_FAILED`                         | Solo campos del propio contenido del usuario                        |
| `VERSION_CONFLICT`                          | Que hay otro editor. Es exactamente el punto                        |
| `NEVER_PUBLISHED`, `LAST_ADMIN`, `CONFLICT` | Estado del propio sitio, nada sensible                              |

**Consecuencias.**

- El panel puede reaccionar a cada caso sin adivinar, que es lo que necesita el flujo de SPEC §9 ("Otra persona guardó cambios mientras editabas" → ofrecer recargar).
- **Coste real:** las actions dejan de poder usar `throw` como control de flujo, y eso obliga a propagar resultados a mano por dentro. Es más verboso y es el precio de que ningún camino se escape sin convertirse en un código.
- `message` va en español llano dirigido al editor, no en jerga. Un `code` sirve al panel; un `message` sirve a la persona.

---

## ADR-401 — `publishAll` es todo-o-nada por entrada, no global

**Contexto.** `SPEC.md` §5.3 dice de `publishAll`: "iterando entries con `status='changed'`; **todo-o-nada por entry**, reporta resultado por key". La spec ya decide; este ADR registra por qué, porque la alternativa parece más segura y no lo es.

**Decisión.** Cada entrada se publica en su propia transacción. Si una falla la validación estricta, las demás se publican igualmente y se devuelve el resultado por clave.

**Consecuencias.**

- Un campo requerido olvidado en una sección que a nadie le urge —un `seo.description` a medias— **no bloquea** la publicación del resto. Con una transacción global lo bloquearía, y el editor tendría que arreglar algo que no estaba tocando para publicar lo que sí acaba de escribir.
- **A cambio:** el sitio puede quedar en un estado mixto, con unas secciones publicadas y otras no. Es visible en el panel (SPEC §9: tarjeta por sección con su estado), así que no es un estado oculto.
- El resultado por clave es obligatorio, no informativo: sin él, el editor no sabe qué se publicó.

---

## ADR-402 — La revisión guarda el estado sustituido, no el entrante

**Contexto.** `SPEC.md` §4 describe `revisions.data` como "snapshot de lo publicado" y §5.3 dice que `publish` hace "snapshot a `revisions`". Ambas frases admiten dos lecturas: el estado que **se va a sustituir** o el que **entra**.

**Decisión.** Se guarda el que se sustituye, es decir, lo que estaba publicado **antes** de esta publicación.

El motivo es para qué sirve una revisión: para volver atrás. Y "atrás" es lo que había. Guardando el estado entrante, la revisión más reciente sería idéntica a lo publicado actual —inútil— y para volver a la versión anterior habría que ir dos pasos atrás en la lista, cosa que nadie espera de un historial.

**Consecuencias.**

- La primera publicación de una entrada **no genera revisión**, porque no había nada que sustituir. El historial de un contenido recién publicado está vacío, y eso es correcto aunque a primera vista parezca un fallo.
- El número de revisiones es siempre uno menos que el número de publicaciones. La poda a 20 de `SPEC.md` §4 se aplica sobre esa cuenta.
- `restoreRevision` lleva el snapshot al **borrador** y no publica (SPEC §9), así que volver atrás sigue siendo una acción deliberada de dos pasos.

---

## ADR-403 — Qué rechazos se auditan, y cuáles no

**Contexto.** `SPEC.md` §5.3 coloca `audit()` después de la lógica, y §4 describe `audit_log` como el rastro de "quién hizo qué". Ninguna de las dos dice qué pasa cuando la operación **no** se hace. Escribir el envoltorio obliga a decidirlo: el primer borrador auditaba solo lo que devolvía el handler, y un editor intentando ejecutar una action de administrador no dejaba ni una línea. Lo detectó un test que afirmaba justo eso.

**Decisión.** Se audita **todo lo que ocurre después de que el límite haya dado el visto bueno**: `FORBIDDEN`, `VALIDATION_FAILED`, `INTERNAL` y los fallos que devuelve el handler, cada uno con su código en `meta`. Quedan fuera dos casos:

- `UNAUTHORIZED`. No hay actor que registrar, y quien lo dispara es un anónimo: una fila por petición sin sesión deja que cualquiera en internet haga crecer una tabla nuestra. Los intentos de acceso sí se auditan, pero en `authenticate.ts`, donde al menos hay un correo.
- `RATE_LIMITED`. Auditar justo lo que el límite acaba de frenar convierte la protección en una escritura por cada petición bloqueada, que es el gasto que el límite existe para evitar.

Para que "después del límite" sea cierto también en el rechazo por rol, **un `FORBIDDEN` consume cuota**. La decisión de rol se sigue tomando antes que la del límite, como fija el orden de §5.3 —un editor llamando a una action de admin recibe `FORBIDDEN`, nunca `RATE_LIMITED`—, pero la cuota se gasta igual.

**Consecuencias.**

- El número de filas de auditoría que puede provocar un editor llamando en bucle a una action que no le corresponde queda acotado por su propia cuota: 20 en cinco minutos, no una por petición.
- Un rechazo por rol gasta cuota de un bucket que ese usuario no puede usar. Es intencionado y no afecta a nadie que trabaje normalmente.
- Un pico de `RATE_LIMITED` no deja rastro en `audit_log`. Si algún día hace falta verlo, el sitio es una métrica o un log, no la tabla de auditoría.

---

## ADR-404 — La lectura pública nunca lanza (resuelve #86)

**Contexto.** `SPEC.md` §5.2 escribe la lectura como `strictSchema(key).parse(row?.published ?? defaults(key))`. El esquema estricto es la puerta de publicación: por ADR-202, un campo `required` no admite ausencia ni valor vacío. `hero.title` es `required` y no tiene `default`, así que ese `.parse()` **lanza** cuando no hay nada publicado — y una landing recién desplegada devuelve 500 hasta que alguien publica. §5.1, en cambio, habla de crear los singletons "con valores **vacíos**/default", y el criterio T-76-2 del issue #76 pide explícitamente "sin publicar → valores por defecto, no error".

Hay un segundo caso que llega más tarde y hace más daño: **añadir un campo `required` a `cms.config.ts` con contenido ya publicado**. Lo publicado deja de pasar el esquema estricto y, con `.parse()`, la landing entera cae por una edición de configuración. Para un CMS auto-hospedable eso es una operación de día 2 normal.

**Decisión.** La lectura pública **no aplica el esquema estricto como puerta y no lanza nunca**. `getContent` y `getCollection` resuelven campo a campo:

1. El valor publicado, si pasa el esquema de **tipo** de su campo.
2. Si no, el `default` de la config.
3. Si tampoco lo hay y el campo es `required`, el **vacío de su tipo** (`''`, `0`, `false`, documento de texto rico vacío, imagen sin `url`).
4. Si es opcional, se omite.

Resolver campo a campo y no bloque a bloque es lo que evita el daño colateral: si la config gana un campo requerido, la sección sigue mostrando todo lo que sí estaba publicado, en vez de quedarse en blanco entera.

Que la palabra "vacíos" salga de la propia §5.1 es lo que convierte esto en una lectura de la spec y no en una desviación de ella.

**Consecuencias.**

- El tipo `Content<K>` sigue siendo cierto: un campo requerido siempre trae un valor del tipo prometido. Puede ser el vacío, y eso es visible al renderizar.
- Una imagen requerida sin publicar llega como `{ mediaId: '', url: '', alt: '' }`. **Los componentes deben tratar `url === ''` como "no hay imagen"**, porque un `<img src="">` provoca una segunda petición a la propia página. Queda anotado para los componentes de M5.
- Cuando lo publicado no pasa el esquema de su campo, se registra en el log del servidor. Sustituir en silencio dejaría una landing mostrando defaults sin que nadie supiera por qué.
- El esquema estricto sigue siendo la puerta de `publish` (§5.3), que es donde tiene sentido: ahí el editor puede arreglar lo que falta. En la lectura no hay nadie a quien pedírselo.

---

## ADR-405 — El caché se prueba donde existe, no donde se define

**Contexto.** `unstable_cache` necesita el `incrementalCache` de Next, que solo existe dentro de una petición. Llamarlo desde Vitest lanza `Invariant: incrementalCache missing`. Eso deja los casos T-76-1 a T-76-3 sin sitio: no se pueden probar contra la función que usará la landing.

**Decisión.** El módulo se parte en dos: `readContent`/`readCollection`, que hacen la consulta y la resolución por campo y no saben nada de caché, y `getContent`/`getCollection`, envoltorios finos de `unstable_cache` con el tag `content:<key>`. La lógica se prueba contra los primeros, en integración y con Postgres real.

Que el envoltorio sea el correcto se comprueba con la propia limitación, que resulta ser un aserto útil: **`getContent` lanza el invariante fuera de una petición y `getDraft` no**. Eso demuestra a la vez que uno está cacheado y que el otro no — que es justo el criterio de #76 ("`getDraft` no se cachea").

**Consecuencias.**

- La invalidación real (publicar y ver la landing cambiar) se verifica en e2e, en M5, donde hay un servidor de verdad. Hasta entonces, lo que hay es que `publish` llama a `revalidateTag` con el tag correcto, y eso sí se prueba en #78.
- El aserto del invariante depende de un mensaje interno de Next. Si una versión lo cambia, el test falla y hay que actualizarlo; es un fallo ruidoso y no silencioso, que es la propiedad que importa.

---

## ADR-406 — Los singletons tienen nombre visible (resuelve #89)

**Contexto.** `SPEC.md` §9 fija el aviso de validación al publicar: "Falta el Título principal en **Portada**". Pero el `cms.config.ts` de §5.1 no le da nombre a ningún singleton: los campos tienen `label`, las colecciones tienen `label`, y los singletons solo tienen su clave técnica. Lo único disponible para nombrar la sección era `hero`, y "Falta el Título principal en hero" es la clave del desarrollador asomando en la interfaz del editor.

**Decisión.** `s.object` acepta un segundo argumento opcional con la etiqueta:

```ts
hero: s.object({ … }, { label: 'Portada' })
```

Compatible hacia atrás y sin tocar la inferencia de tipos, porque los campos siguen siendo el primer argumento. Sin etiqueta se usa la clave.

**Consecuencias.**

- Los tres singletons de `cms.config.ts` pasan a llamarse "Portada", "Sobre nosotros" y "SEO y redes sociales". Son también los nombres que verá el panel en M4.
- El respaldo a la clave técnica es **feo a propósito**: si alguien añade un singleton sin etiqueta, lo verá en el mensaje y lo corregirá. Un respaldo bonito —humanizar la clave a "Hero"— daría un nombre inventado que parece correcto y nadie arreglaría nunca.
- `ObjectSchema.label` es opcional, así que ningún esquema existente deja de compilar.

---

## ADR-407 — Publicar lo mismo no crea revisión, y la comparación tiene que ser estable

**Contexto.** `saveDraft` marca `status = 'changed'` en cada guardado, también cuando el editor escribe una letra y la borra. Sin más, "publicar todo" acabaría publicando entradas que no han cambiado y creando una revisión idéntica a la anterior en cada pasada — comiéndose el presupuesto de 20 revisiones por entrada de `SPEC.md` §4 con copias del mismo estado.

**Decisión.** `publish` compara el borrador validado con lo publicado y, si son iguales, no crea revisión ni reescribe el contenido. Sí corrige el `status`, porque la fila decía "con cambios" y no los tenía.

La comparación se hace con una serialización **estable** —claves ordenadas, recursivamente— y no con `JSON.stringify`. No es un refinamiento teórico: lo publicado vuelve de Postgres como JSONB, que ordena las claves por longitud (`body`, `heading`, `visible`), mientras que Zod las devuelve en el orden del esquema (`heading`, `body`, `visible`). Con `JSON.stringify` a secas, `about` daría "ha cambiado" **siempre**.

Ese detalle sobrevivió a la primera tanda de mutación porque el caso de prueba usaba `hero`, donde los dos órdenes coinciden por casualidad. El caso está ahora escrito sobre `about`.

**Consecuencias.**

- La comparación vive en `publish` y no en `saveDraft`, aunque el `status` inexacto nazca allí. `publish` ya necesita comparar para decidir la revisión, así que se escribe una vez; y equivocarse tiene coste asimétrico: marcar como "sin cambios" algo que sí cambió pierde trabajo del editor, mientras que marcar de más solo publica un no-op.
- `publish` devuelve `changed: false` en ese caso, para que el panel pueda decir "no había nada que publicar" en vez de fingir una publicación.

---

## ADR-408 — `crypto.randomUUID()` en vez de nanoid para las claves de colección

**Contexto.** `SPEC.md` §5.3 escribe la clave de un elemento de colección como `key = collection + '.' + nanoid`. `nanoid` no está entre las dependencias del proyecto, así que seguir la letra exige añadir una.

**Decisión.** Se usa `crypto.randomUUID()`, que viene en la plataforma.

Lo que la clave necesita es ser imposible de adivinar y no colisionar; las dos propiedades las da igual. Lo que aporta nanoid es una cadena más corta —21 caracteres frente a 36—, y esa cadena no la lee nadie: no aparece en ninguna URL pública ni en la interfaz del editor, solo en la columna `key`.

Añadir una dependencia de tiempo de ejecución tiene coste permanente: entra en `pnpm audit` (§7.1 pide cero _findings_ high o critical), hay que actualizarla, y amplía la superficie de suministro. Pagarlo para acortar una cadena que nadie ve no sale a cuenta.

**Consecuencias.**

- Las claves quedan como `testimonials.3f2a…-…`, de 49 caracteres. La columna es `text`, así que no hay límite que apretar.
- Si algún día una clave de colección acabara en una URL pública, conviene revisar esta decisión — no por seguridad, sino por lo fea que quedaría.

---

## ADR-409 — La columna `active` de `users` (resuelve #94)

**Contexto.** `SPEC.md` §5.3 lista `deactivateUser` entre las server actions, con `LAST_ADMIN` como error asociado. La tabla `users` de §4 no tiene ninguna columna donde apoyarlo.

**Decisión.** Se añade `active boolean not null default true`, con el mismo criterio que ADR-301 usó para `password_version`: §4 describe el modelo, no lo cierra, y una acción que la propia spec exige necesita dónde apoyarse.

Las alternativas se descartan por lo que cuestan:

- **Borrar la fila** destruye el rastro y confunde dos operaciones que en cualquier panel son distintas. Quien pulsa "desactivar" no espera "eliminar".
- **Reutilizar `locked_until` con una fecha lejana** mezcla el bloqueo por intentos fallidos (§7.1), que se levanta solo, con una desactivación, que no. Mirando la fila nadie sabría cuál de las dos es.

**Consecuencias, y son la parte que importa** — sin ellas la desactivación es un cartel en la puerta en vez de una cerradura:

- `authenticate` rechaza a un usuario inactivo **verificando igualmente contra el señuelo**. Responder antes sin gastar el tiempo de Argon2 haría que un intento contra una cuenta desactivada respondiera mucho más rápido, y eso convierte "¿existe y está activa esta cuenta?" en algo que se mide con un cronómetro.
- `deactivateUser` incrementa `password_version`, que expulsa las sesiones abiertas (ADR-301). Sin eso, la persona a la que acabas de desactivar sigue trabajando siete días.
- `isSessionStillValid` comprueba `active` además de la versión. Es redundante con lo anterior y está a propósito: la primera cerradura vive en otra action y podría dejar de estar.
- La cuenta de administradores para `LAST_ADMIN` mira solo los **activos**. Contar a un administrador que no puede entrar sería contar a alguien que no administra nada, y dejaría degradar al único que sí puede.

---

## ADR-410 — Los ajustes `site` y `seo`, y en qué se diferencian del contenido

**Contexto.** `SPEC.md` §4 define la tabla `settings` con las claves `'seo' | 'site' | 'setup_completed'`, y §5.3 da a `updateSettings` la entrada `{ key: 'seo'|'site', value }` con un "valida por schema" que no concreta cuál. No hay ningún esquema declarado para esos valores, así que hay que fijarlo.

Y hay una ambigüedad que se nota enseguida: **`cms.config.ts` ya tiene un singleton llamado `seo`**. Dos cosas con el mismo nombre y distinto comportamiento es la clase de detalle que se resuelve mal si no se nombra.

**Decisión.** Son cosas distintas y se tratan como tales:

- El **singleton `seo`** es contenido. Lo edita quien escribe, pasa por borrador y publicación, y tiene historial.
- El **ajuste `seo`** son los valores por defecto del sitio, que se aplican donde el contenido no dice nada. Los toca un administrador, tienen efecto inmediato y no se publican: no son texto de una página, son configuración.

Los esquemas, declarados en `cms/actions/settings.actions.ts` y `strict()`:

| Clave  | Campos                                                                                       |
| ------ | -------------------------------------------------------------------------------------------- |
| `site` | `siteName` (obligatorio, 1–120)                                                              |
| `seo`  | `defaultTitle` (≤60), `defaultDescription` (≤160), `ogImageUrl` (≤2048), los tres opcionales |

**Consecuencias.**

- Un solo tag de caché, `settings`, para las dos claves: se leen en el layout, así que cualquier cambio afecta a todas las páginas y separar por clave no ahorraría nada.
- `readSettings` cae a los valores por defecto si lo guardado ya no encaja con su esquema, con el mismo criterio que ADR-404: un ajuste que dejó de encajar no puede tumbar el sitio entero.
- `site.siteName` toma su valor por defecto de `cms.config.ts`, así que un despliegue recién hecho renderiza sin que nadie haya guardado nada.
- `ogImageUrl` no se valida con `z.url()`: ahí caben rutas internas además de absolutas, y el criterio de qué destino es aceptable ya está en `isSafeLink`. Dos validaciones del mismo concepto acabarían discrepando.

---

## ADR-411 — La lista de protocolos de enlace se copia al cliente, con un test que la amarra

**Contexto.** `cms/core/links.ts` es la única autoridad sobre qué destino de enlace es aceptable, y es `server-only` por decisión de M1, que además dejó escrito: "si M4 quiere aviso en vivo, que lo decida entonces y con su ADR". Este es ese momento.

El editor de texto rico necesita saber qué protocolos admite **mientras el editor escribe**. Sin eso, Tiptap usa su propia lista —más larga que la nuestra— y el saneador del servidor borra el enlace al guardar: el editor ve "Guardado ✓" y su enlace ha desaparecido sin que nadie le diga nada.

Exponer `links.ts` al cliente exigiría la exención `// isomorphic:`, y el test del issue #46 solo la concede a módulos que **no emiten ni una línea de JavaScript**. `links.ts` emite bastante, así que esa puerta está cerrada — y está bien que lo esté.

**Decisión.** Se copia **solo el dato** —los cuatro protocolos— a `cms/ui/fields/link-protocols.ts`, y **un test compara las dos listas y falla si divergen**.

La lógica no se duplica: los caracteres de control, el `//host` disfrazado de ruta y el resto de comprobaciones siguen viviendo únicamente en el servidor, que es quien decide lo que se guarda. Lo del cliente es un aviso, no una validación.

**Consecuencias.**

- Duplicar sin el test sería dejar dos verdades sueltas esperando a separarse. Con él, separarse rompe CI, que es la única forma de duplicación que me parece aceptable.
- El test tiene un segundo caso que no depende del primero: que ninguna de las dos listas contenga `javascript`, `data`, `blob`, `vbscript` ni `file`. Si alguien "arregla" una divergencia ampliando las dos a la vez, ese sigue en pie.
- La frontera `server-only` de SPEC §7.1 queda intacta y la exención de #46 sigue siendo la de un único módulo que no emite JavaScript.

---

## ADR-412 — El canje de la invitación no es una server action, y su lista de rutas públicas vive fuera de `cms/auth`

**Contexto.** `inviteUser` (#81) crea la cuenta con una contraseña aleatoria que no se devuelve nunca y entrega un enlace firmado de 24 h. Faltaba dónde canjearlo: hasta #106, esa cuenta era una cuenta a la que no podía entrar nadie.

El problema es que **quien canjea no tiene sesión**, y `defineAction` empieza por `requireSession`. Todo lo que pasa por `cms/actions` exige rol, y aquí no hay ninguno que exigir.

**Decisión.** Tres piezas:

1. **`cms/auth/invitations.ts`, no una action.** Sigue el camino que ya abrió el bootstrap (`cms/auth/setup.ts`): un módulo del servidor con su propio límite de intentos, su validación y su auditoría, invocado desde un `'use server'` de la página. La alternativa —añadir un nivel `'publico'` a `defineAction`— habría metido un camino sin sesión en el envoltorio por el que pasa **todo** lo demás, y ese envoltorio es lo que sostiene "chequeo de rol en cada action" (SPEC §7.1). Un solo hueco ahí vale menos que dos módulos parecidos.

2. **De un solo uso sin columna nueva.** El enlace lleva dentro de la firma el `password_version` de la cuenta. Canjear lo incrementa, así que el mismo enlace deja de coincidir. Es ADR-301 reutilizado: sin tabla que limpiar y sin una segunda caducidad que vigilar. La consecuencia, que conviene tener escrita: **cualquier cosa que suba esa versión gasta el enlace**, no solo canjearlo.

3. **`cms/routes.ts` fuera de la frontera.** El middleware corre en edge, donde no se carga un módulo `server-only`, y la exención `// isomorphic:` está reservada a módulos que no emiten JavaScript. Así que la lista de rutas públicas del panel vive fuera de `cms/{core,db,auth,security}`. No es esquivar la frontera: lo que esa frontera protege son credenciales, consultas y sesiones, y esto es una lista de direcciones que ya se puede deducir pidiéndolas.

**Por qué el orden de comprobación es el contrario al del bootstrap.** `completeSetup` valida la contraseña **antes** que el token, a propósito: allí el token se adivina a fuerza bruta y responder "contraseña débil" confirmaría haber acertado. Aquí el enlace es un HMAC de 24 h —no se adivina— y su validez **ya es observable**, porque la página tiene que comprobarla para decidir si pinta el formulario o devuelve 404. Sin oráculo que cerrar, lo que queda es a quién le sirve más cada orden: con la contraseña primero, quien llega con un enlace muerto la corrige, la reenvía y solo entonces descubre que necesita pedir otro. Se dice primero el problema que bloquea.

**Consecuencias.**

- Un enlace inválido, caducado, ya usado, de otro propósito o de una cuenta desactivada dan **404**, todos igual. Distinguirlos confirmaría que ese enlace fue real alguna vez.
- La lista de rutas públicas es **una sola constante** que consultan el middleware y el test estructural de #70. Con dos copias, abrir una ruta en el middleware sin tocar el test dejaría una página sin guard y el test en verde.
- El rol se comprueba **en cada página** con `soloAdmin()`, y hay un test que enumera las pantallas del panel y exige que cada una declare qué acceso pide y que las de administración llamen al guard. Esconder la entrada del menú no cierra nada.

---

## ADR-500 — La validación de enlaces sale de `cms/core/` y deja de estar duplicada (deroga la copia de ADR-411)

**Contexto.** `isSafeLink` vivía en `cms/core/links.ts` con `server-only`. Su propio comentario anticipaba este momento:

> Sería cómodo compartirla con el panel para avisar al editor mientras teclea, pero eso exigiría marcarla como isomorfa […] Si M4 quiere aviso en vivo, que lo decida entonces y con su ADR.

M4 lo resolvió sin tocarla: ADR-411 copió **solo el dato** —los cuatro protocolos— a `cms/ui/fields/link-protocols.ts`, con un test que falla si las dos listas divergen. La lógica siguió viviendo en un solo sitio.

M5 rompe ese equilibrio. `<RichText>` decide **al renderizar** si un `href` se convierte en enlace, y eso ocurre en el navegador: en la landing y en la vista previa. Ya no basta con el dato — hace falta la decisión. Y aparece un segundo consumidor con el mismo problema: el enlace del botón de la portada (#143).

Las salidas eran dos:

- **Duplicar la lógica** en un módulo de cliente. Dos implementaciones que pueden separarse **en comportamiento**, no solo en datos: un test que compare listas no detecta que una trate distinto los caracteres de control o el `//host` disfrazado de ruta.
- **Sacarla de la frontera.**

**Decisión.** `cms/links.ts`, fuera de los árboles protegidos, sin `server-only`, importable desde servidor y cliente. Una sola implementación para cinco consumidores: el esquema al guardar, el filtrado de marcas del richtext, los ajustes del sitio, el aviso en vivo del editor y el renderizador de la landing.

**Por qué esto no abre la frontera de §7.1.** Lo que esa frontera protege son **credenciales, consultas y sesiones** — §7.1 la enuncia bajo "Secretos en cliente". `isSafeLink` es un predicado puro sobre cadenas: no lee el entorno, no toca la base de datos, no importa nada. Mandarlo al navegador no revela nada que el navegador no pueda deducir probando enlaces. Es el mismo criterio con el que `cms/routes.ts` quedó fuera en M4.

**Consecuencias.**

- **Desaparece la copia de ADR-411** y con ella su test de divergencia. No es una pérdida de cobertura: una implementación no puede divergir de sí misma, y eso es más fuerte que un test que vigila dos.
- **Se conserva la otra mitad de aquel test** —que la lista no admita `javascript:`, `data:`, `blob:`, `vbscript:` ni `file:`— movida a `tests/unit/links.test.ts`. Esa sí seguía haciendo falta: protege de que alguien **amplíe** la lista, que es justo lo que el test de divergencia no habría impedido si se ampliaban las dos a la vez.
- **La lista se exporta congelada.** Ahora la reciben componentes de cliente, y una lista mutable compartida es una lista que alguien amplía en tiempo de ejecución sin que ningún test se entere. Con su test.
- Los tres importadores de `cms/core` (`richtext`, `schema-gen`, `settings`) pasan a `@/cms/links`. Nada más cambia de comportamiento.
- **Coste:** la landing se lleva unas treinta líneas de JavaScript que antes no descargaba. A cambio, un enlace hostil que hubiera entrado a la base de datos por una restauración o un `psql` no se pinta.

---

## ADR-501 — La vista previa carga el borrador **solo** de la clave del token, y lo publicado del resto

**Contexto.** `SPEC.md` §6.1, paso 2, dice que `/preview` "carga **drafts** de todo el contenido". Y el issue #82 pidió, al crear el token, lo contrario: que la clave viaje **dentro** de la firma porque "un token sin clave dentro serviría para cualquier entrada, y el enlace compartible de §6.1 se convertiría en una llave maestra de la vista previa".

Las dos cosas no encajan. Si la ruta carga todos los borradores, la clave del token no acota nada: cualquier token válido enseña todo lo que hay sin publicar en el sitio, durante las dos horas que vive.

Y eso importa porque **el enlace se comparte sin querer**: vive en la URL de un iframe, pasa por el historial del navegador y por cualquier captura de pantalla del panel.

**Decisión.** La ruta carga:

- El **borrador** de la clave que autoriza el token.
- Lo **publicado** de todo lo demás.

Así la vista previa sigue siendo la landing entera —que es lo que hace falta para ver una sección en su sitio, y lo que pide §6.1— y un enlace filtrado expone exactamente una sección sin publicar, la que su dueño estaba editando.

**Por qué no la alternativa evidente.** Cargar todos los borradores y confiar en que el token caduque en dos horas traslada la protección al tiempo, y el tiempo no distingue entre quien debe verlo y quien no.

**Consecuencias.**

- **Es una desviación de la letra de §6.1**, y va escrita aquí en vez de resuelta en silencio. Lo que se pierde es previsualizar varias secciones sin publicar a la vez; lo que se gana es que el enlace valga para lo que dice que vale.
- Quien edita **ve su sección con el resto del sitio como está publicado**, que además es más fiel a lo que verá el visitante cuando publique solo eso.
- Un token con una clave que ya no existe en `cms.config.ts` —porque la configuración cambió después de emitirlo— no es un error: se sirve la landing publicada, sin borrador. Responder 404 castigaría a quien no ha hecho nada raro.
- La ruta **no escribe nada**. La vista previa no llama a ninguna action, y hay un test que lo afirma sobre la base de datos.

---

## ADR-502 — La landing se sirve dinámica, con la medida delante (resuelve #71)

**Contexto.** `SPEC.md` §7.3 exige que, sin usuarios en la base de datos, cualquier ruta lleve a `/setup`. Hasta M5 eso era un `redirect` en el layout de `(site)`, con `force-dynamic` obligatorio: sin él, Next prerenderiza la landing durante el build y el guard consulta la base ahí mismo.

`SPEC.md` §8 exige lo contrario para esa misma ruta: "server components + **ISR por tags**", y una ruta dinámica no se cachea.

El issue #71 pedía explícitamente **medir antes de decidir**, y no antes de que existiera contenido real. Ese momento es ahora.

**Lo medido.** Las dos versiones construidas y servidas con `next start`, veinte peticiones cada una:

| Versión                    | mínimo | mediana    | p90    |
| -------------------------- | ------ | ---------- | ------ |
| Estática (prerenderizada)  | 3,1 ms | **3,6 ms** | 5,3 ms |
| Dinámica (`force-dynamic`) | 5,7 ms | **6,8 ms** | 7,7 ms |

Poco más de 3 ms de diferencia, sobre un presupuesto de LCP de **2500 ms** en 4G. La red domina por tres órdenes de magnitud.

**Lo que cuesta la versión estática.** Prerenderizar la landing la consulta en tiempo de construcción, así que **`pnpm build` pasa a exigir una base de datos accesible**. Lo comprobé: un build limpio sin `DATABASE_URL` falla con `Error occurred prerendering page "/"`.

En Vercel eso no molesta —la integración inyecta la variable y la base está viva—. Pero `SPEC.md` §0 exige **auto-hospedable**, y ahí lo normal es construir una imagen sin la base delante y arrancarla después. Esa construcción dejaría de funcionar.

**Decisión.** La landing sigue con `force-dynamic`. Es una desviación de la letra de §8 y va escrita aquí.

**Por qué esto no incumple lo que §8 promete.** La frase que §8 usa para explicarse es: "el visitante nunca toca la BD en el hot path si el caché está caliente". **Eso se cumple**: las lecturas pasan por `unstable_cache` con los tags que invalida `publish`, y una petición con el caché caliente no consulta nada. Lo que se paga son los 3 ms de render, no la consulta.

**Y lo que sí cambia.** El `redirect` del layout se va. En su lugar, la página comprueba si el sitio está configurado a través de `isSiteConfigured()` —cacheada con el tag `settings`, que es la tabla donde vive `setup_completed`— y enseña un aviso con el camino a `/setup`. §7.3 se sigue cumpliendo: se llega igual. Y quien acaba de desplegar se encuentra una explicación en vez de un salto.

`completeSetup` invalida ese tag, así que el aviso desaparece en cuanto hay dueño.

**Consecuencias.**

- **Volver a la versión estática es quitar una línea** —`export const dynamic = 'force-dynamic'`—, y está dicho en el propio fichero. El día que el despliegue garantice la base en tiempo de construcción, la decisión se revierte sin rediseñar nada.
- **El build sigue sin necesitar base de datos**, que es lo que permite que el job de `build` en CI sea rápido y no arrastre un contenedor de Postgres.
- Las medidas son **locales, con Postgres en la misma máquina y una landing pequeña**. No las extrapolo: si algún día el contenido crece mucho, hay que volver a medir antes de dar por buena esta decisión. Es exactamente lo que pedía #71.

---

## ADR-600 — El tope de `publishAll` se queda, y el bucle que lo encadena vive en el cliente (resuelve #119)

**Contexto.** `publishAll` publica como mucho cien entradas por llamada. El tope existe porque el bucle corre dentro de una Server Action, en secuencia, y en un despliegue serverless la función tiene un límite de duración. Al agotarse **no se pierde lo publicado** —cada entrada va en su propia transacción— pero sí el informe: la petición muere y el editor no sabe qué pasó con su sitio.

Con tres singletons no se nota. Con una colección de doscientos elementos modificados, sí.

**Las salidas evaluadas.**

| Salida                              | Por qué no                                                                                                                                                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Subir el tope**                   | Mueve el problema en vez de resolverlo: con mil entradas se choca igual, y el número al que se sube sería tan arbitrario como el actual                                                                                      |
| **Una operación en segundo plano**  | Exige una cola, que `SPEC.md` §2 no contempla y que un despliegue auto-hospedado tendría que montar aparte. Y cambia la experiencia: el editor pulsa y **deja de ver el resultado**, que es justo lo que §9 pide que no pase |
| **Publicar en menos transacciones** | Rompe el todo-o-nada **por entrada** de ADR-401: una sección con un campo obligatorio vacío tumbaría el lote entero                                                                                                          |

**Decisión.** El tope se queda en cien, y **el bucle que encadena las llamadas vive en el cliente**, en el botón de "Publicar todo".

Cada llamada publica como mucho cien entradas, así que ninguna se acerca al límite de duración. El botón repite mientras el servidor diga que quedan, **acumulando los informes** para que al final se vea el total y no el del último tramo.

**La condición de parada, que es la parte delicada.** Se para cuando no quedan **o cuando una vuelta no publica ni falla nada**. Lo segundo es lo que impide un bucle infinito: si el servidor dice que quedan y no avanza, insistir sería castigar la base de datos de alguien sin arreglar nada. En ese caso la pantalla lo dice, y **no** invita a volver a pulsar — sería mandar a repetir lo que acaba de no funcionar.

**Consecuencias.**

- Publicar un sitio grande deja de depender de que la petición aguante, que era el criterio de #119.
- Se conservan las dos propiedades que importaban: **todo-o-nada por entrada** y **el informe de lo que se quedó fuera**.
- **Sigue dependiendo de que la pestaña esté abierta.** Cerrarla a mitad deja el sitio publicado a medias — sin perder nada, porque cada entrada está confirmada, pero sin terminar. Es aceptable para el caso que este producto describe y hay que decirlo: la alternativa era la cola, y su coste es mayor.
- El tope sigue siendo un número elegido a ojo. Lo que cambia es que **ya no se nota**.

---

## ADR-601 — El presupuesto de JavaScript se mide en dos números, porque el de §8 no lo cumple ningún stack (resuelve #154)

**Contexto.** `SPEC.md` §8 fija "JS de cliente en la landing ≤ 60 KB gz". §2 fija el stack: Next 15 App Router y React 19.

Las dos cosas no caben. Medido comprimiendo los ficheros que el manifiesto asocia a cada ruta, y contrastado con lo que el navegador transfiere de verdad:

| Qué                                                                               | gz           |
| --------------------------------------------------------------------------------- | ------------ |
| Armazón: `/_not-found` + el layout raíz — **ni un componente de cliente nuestro** | **101,6 KB** |
| Landing completa                                                                  | **106,1 KB** |
| **Lo que aporta nuestro código**                                                  | **5,6 KB**   |

El navegador transfiere 106,9 KB al abrir `/`, lo que confirma la medida.

O sea que **el armazón se pasa del presupuesto por 41,6 KB antes de escribir una línea**, y nuestro código entero cabe siete veces en esa diferencia. La salida que §8 anticipa —hacer server components las secciones textuales— ahorraría como mucho esos 5,6 KB y rompería el contrato de §6.3.

**Decisión.** Dos números, los dos bloqueantes:

1. **Nuestro código: ≤ 12 KB gz.** Lo que las rutas de la landing descargan y una ruta sin componentes de cliente nuestros no.
2. **Techo del total: ≤ 120 KB gz.** No es un objetivo a bajar: es un detector de que el armazón creció.

**De dónde sale el 12, que es la parte que importa.** No de lo que sonaba bien. Puse 20 KB y lo probé metiendo `zod` en una sección de la landing —el fallo típico, una librería que entra por la puerta de atrás—. Sumó 12,6 KB y **cabía**, con 1,8 de margen. Un presupuesto que deja pasar justo lo que existe para cazar no sirve de nada. Con 12, esa misma librería se pasa por seis, y doblar nuestro código sigue siendo posible: son unas doce secciones más.

**Cómo se separa una cosa de otra, que es lo que hace esto honesto.** El armazón se mide contra una ruta que no contiene ningún componente de cliente nuestro. Así la frontera **se recalibra sola** cuando el framework cambie, en vez de depender de una lista de ficheros escrita a mano que se queda vieja en la primera actualización.

**Consecuencias.**

- **Es una desviación de la letra de §8**, y va aquí con las medidas dentro. Lo que §8 protege de verdad —que la landing no engorde y que el visitante no descargue código del panel— sigue siendo comprobable y bloqueante.
- **Los otros tres presupuestos de §8 sí se cumplen**, y con holgura: medidos con Lighthouse en perfil móvil contra la landing con contenido de ejemplo, **performance 100, accesibilidad 100 y LCP 1,7 s** sobre un límite de 2,5 s.
- Si el techo del total salta, **la respuesta no es subirlo**: es mirar qué creció. Está dicho en el script y en el mensaje de error.
- **Lighthouse no es una dependencia del proyecto.** `@lhci/cli` arrastra tres vulnerabilidades altas por vía transitiva —`tmp` y `extract-zip`, esta última **sin versión corregida**— y §11 exige `pnpm audit` sin findings altos. Se ejecuta con `pnpm dlx` y versión fijada, en un contenedor de usar y tirar. No es esconder el aviso: es que el aviso describa lo que debe describir, que son las dependencias del producto. Lo descubrió CI al poner el job en rojo, no una revisión posterior.

---

## ADR-700 — Un segundo almacén de imágenes, en disco y **solo en desarrollo** (resuelve #168)

**Contexto.** `SPEC.md` §2 nombra Vercel Blob y solo ese, y ADR-005 fija que el navegador sube directo al proveedor sin pasar por nuestro servidor. La consecuencia práctica apareció al probar el CMS en local: **sin cuenta de Vercel no se puede subir una imagen**. Quien clona el repositorio puede escribir textos, crear colecciones, publicar, invitar gente y cambiar ajustes; lo único que no puede ejercitar es el camino que acepta ficheros de fuera, que es el que más miedo da.

`SPEC.md` §0 pide auto-hospedable. Un producto que exige darse de alta en un proveedor **para verlo funcionar** no lo es del todo.

**Las salidas evaluadas.**

| Salida                                          | Por qué no                                                                                                                                                                                                           |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Documentar que hace falta una cuenta y ya**   | Es lo que había. Deja el camino de subida sin poder probarse a mano por nadie que no pague un proveedor, y a la primera persona que llega la deja sin ver la mitad del producto                                      |
| **Un adaptador genérico de almacenamiento**     | Una interfaz, un registro de proveedores y un ajuste para elegir, con **un** caso real y otro imaginado. La abstracción saldría del ejemplo que la inspiró y habría que rehacerla al aparecer el tercero             |
| **Simular Vercel Blob en local**                | Un servidor falso que habla su protocolo. Todo el coste de mantener una imitación, y lo que se prueba sigue sin ser el camino de verdad                                                                              |
| **Un almacén en disco para todos los entornos** | El disco de una función serverless es efímero y no se comparte entre instancias: desplegado, **acepta el fichero, dice que todo fue bien y lo pierde**. De los fallos posibles es el peor, porque se parece al éxito |

**Decisión.** Un segundo camino de almacenamiento que guarda en el disco y sirve desde una ruta propia, activo **solo si no hay `BLOB_READ_WRITE_TOKEN` y `NODE_ENV` no es `production`**.

Las dos condiciones a la vez, y la segunda es la que hace aceptable a la primera. Vive sola en `cms/security/almacen-local.ts` —entra el entorno, sale un booleano— precisamente para que se pueda probar sin servidor ni base de datos: una condición de seguridad metida dentro de un manejador acaba comprobándose de refilón en un test que va de otra cosa.

**Lo que NO cambia.** El camino de Vercel se queda exactamente igual, ADR-005 incluido. Y `decidirSubida()` es **la misma función para los dos**: la allowlist, el tope, el rechazo del SVG y el nombre generado no se duplican ni se tocan.

**Consecuencias.**

- Se puede probar el CMS entero sin cuenta en ningún sitio, que era el criterio de #168.
- **El camino local mide el tamaño de verdad** y el de Vercel no: allí lo declara el cliente (deuda aceptada en `docs/PENDIENTES.md`). Hay que decirlo alto porque invita a la conclusión contraria — **la deuda sigue viva**, porque lo que se despliega es el otro camino.
- **Lo subido en local no existe en producción.** Las filas de `media` guardan `/api/media/local/…`, una ruta que en un despliegue devuelve 404. No hay migración entre almacenes y no se planea: son las imágenes de prueba de quien desarrolla.
- **Se lee el cuerpo entero antes de poder rechazarlo por tamaño.** `request.formData()` tiene que consumir el multipart para saber cuánto pesa. En una ruta de producción sería inaceptable; aquí corre en el `localhost` de quien desarrolla, con sesión y contra su propia máquina.
- La ruta que sirve es **la única parte peligrosa**: convierte una cadena de fuera en una lectura de disco. No se sanea la ruta recibida —sanear es un juego que se pierde— sino que se exige la forma exacta que genera `generarPathname()`.

**Qué lo revertiría.** Que aparezca un tercer almacén de verdad: ahí sí habría tres ejemplos delante para decidir la abstracción, en vez de dos y una suposición. Y si alguien quisiera esto en un servidor propio con disco persistente, **lo único que hay que cambiar es `usarAlmacenLocal()`** — que está sola por esta razón. Habría que decidir antes dónde vive el directorio, cómo se respalda y qué pasa al escalar a dos instancias, que es un producto distinto del que describe §2.

---

## ADR-701 — La web puede vivir fuera, y los borradores salen de la aplicación (acota ADR-001, resuelve #176)

**Contexto.** `SPEC.md` §0 dice "no es headless multi-sitio: un despliegue = una landing = un CMS", y **ADR-001 evaluó exactamente lo que ahora se pide y lo descartó**: la opción B —admin y sitio separados— aparecía en su tabla como "requiere iframe cross-origin + CORS". Su justificación fue que el requisito "la preview implementa la página dentro del mismo CMS" _se resuelve de forma nativa_ si el admin renderiza los mismos componentes.

O sea: **el acoplamiento no es una consecuencia del diseño, es lo que hizo ganar al diseño.** Ese razonamiento sigue siendo correcto para una web que vive aquí. Lo que ha cambiado no es que estuviera mal, es el producto que se quiere: alimentar una web hospedada en otro sitio, conservando la vista previa.

**Y hay un límite que no depende de nosotros.** Una web que no sabe que existimos no puede enseñar contenido sin publicar: renderiza lo suyo, desde su fuente. Para enseñar un borrador tiene que pedírnoslo.

**Las salidas evaluadas.**

| Salida                                                     | Por qué no                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mantener el acoplamiento**                               | Es lo que hay hoy y sigue siendo lo mejor para una web que pueda vivir en el repositorio. No resuelve el caso pedido                                                                                                                                       |
| **Una copia de la web dentro del CMS, para previsualizar** | Dos implementaciones de lo mismo. La vista previa enseñaría la copia, y en cuanto divergen empieza a mentir **justo cuando se usa para decidir si publicar** — que es lo que el propio `app/preview/page.tsx` advierte que no puede pasar                  |
| **Proxy: pedir el HTML de la web y sustituir los textos**  | Funciona con lo que sirve el servidor y falla con todo lo que se pinte en el cliente. Y lo peor no es que falle: es que **quien mira no puede saber en cuál de los dos casos está**. Una vista previa que a veces miente es peor que no tener vista previa |
| **Multi-tenant (la opción C de ADR-001)**                  | Modelo de contenido por sitio, permisos por sitio, aislamiento. Toca §4 y §7 enteras para resolver un problema que no se tiene: se quiere una web por CMS, solo que la web pueda estar fuera                                                               |

**Decisión.** La web de destino puede vivir fuera, **colaborando**: incluye un cliente nuestro que lee los borradores del CMS y escucha los cambios en vivo.

**Se mantiene 1 CMS = 1 web.** Lo que se deroga de §0 es "no es headless", no "un despliegue = una landing". El producto sigue sin ser multi-sitio.

**La consecuencia que hay que escribir con todas las letras: los borradores salen de la aplicación.** Hoy no salen nunca — la ruta pública sirve solo lo publicado y su propio comentario dice que filtrar un borrador ahí "es publicar sin querer, y sin que nadie pulse nada". Esa propiedad se acaba. A cambio de qué:

- **Una ruta nueva y solo esa.** `GET /api/content/:key` no cambia: sigue sin borradores y sin CORS. Los borradores salen únicamente por `/api/preview/contenido`.
- **Token de propósito propio y vida corta.** `preview-remoto`, 15 minutos, contra las 2 horas del actual. El token viaja a un tercero y acaba en su historial y en sus registros; los propósitos separados hacen que ninguno de los dos sirva en la ruta del otro, y eso lo comprueba `verifyToken` sin código nuevo.
- **Lista de orígenes por variable de entorno, no por ajuste del panel.** Esta lista decide quién puede leer contenido sin publicar: un ajuste en la base de datos lo cambia cualquiera con una sesión de administrador, o cualquiera que consiga una. Una variable de entorno solo la cambia quien despliega.
- **Sin la variable, nada de esto existe.** La ruta responde 404 y la CSP es byte a byte la de hoy. Se apaga entera, no se degrada.
- **Ningún `*`, en ningún lado.** Ni en `Access-Control-Allow-Origin` ni en `postMessage`. Lo segundo ya era así y no se relaja: se parametriza.

**Consecuencias.**

- Se puede alimentar una web externa con vista previa en vivo, que era el criterio de #176.
- **La web destino hay que tocarla.** No es un efecto secundario, es la premisa: sin colaboración no hay borradores que enseñar. Quien no pueda tocarla, no tiene esta funcionalidad — y es mejor eso que un proxy que acierta a veces.
- **La superficie de ataque crece en un endpoint.** Es el único que sirve contenido sin publicar, y por eso concentra token, propósito, TTL corto, lista de orígenes y `no-store`. Es también donde hay que mirar primero cuando algo huela mal.
- `SPEC.md` §0 queda desactualizado en esa frase. **Se cambia el documento**, no se deja que el código lo contradiga en silencio.

**Qué lo revertiría.** Que la web de destino pueda vivir en el repositorio. Entonces esto sobra, y ADR-001 vuelve a valer entero: es mejor diseño cuando se puede aplicar.

---

## ADR-702 — Las migraciones se aplican al construir el despliegue (resuelve #192)

**Contexto.** No las aplicaba nadie. El workflow de CI ejecuta `pnpm db:migrate` para sus bases de test, y quien desarrolla lo hace a mano; fuera de ahí, ningún camino del código llama a `migrate`. Un despliegue nuevo se quedaba con una base de datos sin tablas.

**Y el `README.md` promete un botón de un clic.** Comprobado contra una base vacía: `/setup` —la pantalla a la que ese botón te manda— respondía **500**, con `relation "settings" does not exist` en el registro. O sea que la promesa del botón era falsa desde el primer día y nadie lo había ejecutado.

**Las salidas evaluadas.**

| Salida                                    | Por qué no                                                                                                                                                                                                                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Documentar un paso manual**             | Es lo más barato y deja el botón mintiendo. Quien despliega con un clic no va a leer un paso 3 bis; y el síntoma —un 500 en la primera pantalla— no dice qué falta                                                          |
| **Migrar al arrancar la aplicación**      | Arrancar pasa muchas veces y **a la vez**: cada arranque en frío de una función serverless. Migrar es una operación con estado que no quiere compañía, y el primer despliegue con tráfico tendría varias corriendo a la vez |
| **Migrar en un paso aparte del pipeline** | No hay pipeline propio: el despliegue lo hace Vercel desde el repositorio. Añadir uno es montar infraestructura para un proyecto cuyo §0 pide auto-hospedable con un clic                                                   |

**Decisión.** La construcción aplica las migraciones **antes** de `next build`, cuando hay `DATABASE_URL`.

- **La construcción pasa una vez por despliegue**, tiene las variables delante y puede fallar sin dejar nada a medias: si la migración no va, no hay despliegue.
- **Sin `DATABASE_URL` no se falla: se salta y se avisa.** El job de `build` de CI construye sin base de datos a propósito —`next build` es también el guard de la frontera servidor/cliente de §7.1— y exigirla ahí dejaría el pipeline en rojo por algo que no es un fallo. Es el caso T-192-2, y es el que se rompe sin querer al arreglar el otro.

**Consecuencias, y hay una incómoda.**

- El botón del README hace lo que dice. Comprobado de punta a punta contra una base vacía: antes 500, ahora 200 con la pantalla de instalación.
- **Una migración que falla tumba el despliegue entero**, no solo la parte que la necesitaba. Es la dirección correcta —desplegar código que no cuadra con su base es peor— pero conviene saberlo antes de que pase.
- **Las construcciones de vista previa migran la misma base que producción** si comparten `DATABASE_URL`, que es lo que hace Vercel por omisión. Una rama con una migración nueva la aplica a la base de producción al construirse, antes de que nadie la apruebe. **No está resuelto**: se resuelve dando a las vistas previas su propia base, y queda anotado en `docs/PENDIENTES.md`.
- Dos construcciones a la vez pueden intentar migrar a la vez. Drizzle lleva su tabla de migraciones y la segunda falla en vez de duplicar; falla ruidosamente, que es lo aceptable.

**Qué lo revertiría.** Que el despliegue deje de ser "un repositorio y un botón". Con un pipeline propio, el sitio de esto es un paso suyo, antes de publicar y con permiso para parar.

---

## ADR-703 — `connect-src` deja salir las subidas a Vercel Blob (resuelve #197)

**Contexto.** ADR-005 manda el fichero **del navegador a Vercel Blob directamente**, sin pasar por nuestro servidor. `SPEC.md` §7.2 fija `connect-src 'self'`. Las dos decisiones son incompatibles y nadie lo notó en dos hitos.

**Cómo se veía.** En el primer despliegue de verdad, subir una imagen se quedaba en «Subiendo…» indefinidamente: `POST /api/media/upload` respondía **200** —el token se emitía bien—, el almacén de Blob quedaba **vacío** y no había ni un error en el registro del servidor, porque el servidor había hecho su parte. El navegador bloqueaba la conexión antes de que saliera.

**Por qué no lo cazó nada.** En local ese camino **no existe**: sin `BLOB_READ_WRITE_TOKEN` las subidas van al disco (ADR-700), o sea al propio origen, que `'self'` permite. Lo que se despliega —el único camino que usa Vercel Blob— no lo ejercitaba ningún test, ni unitario, ni de integración, ni e2e. Está anotado desde M6 en `docs/PENDIENTES.md`: «lo que se despliega sigue siendo el otro camino».

**Las salidas evaluadas.**

| Salida                                              | Por qué no                                                                                                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Que el fichero pase por nuestro servidor**        | Es exactamente lo que ADR-005 evita, y por un motivo que sigue en pie: el límite de cuerpo de una función serverless. Volver atrás cambia el problema por uno peor |
| **`connect-src 'self' https:`**                     | Deja al navegador del panel hablar con **cualquier** sitio por HTTPS. Resuelve el caso y desarma la directiva: lo que una CSP existe para impedir                  |
| **Quitar `connect-src` y heredar de `default-src`** | `default-src` es `'self'`: el mismo bloqueo, escrito de otra forma                                                                                                 |

**Decisión.** `connect-src 'self' https://vercel.com`. Un origen concreto, el que usa `getApiUrl()` de `@vercel/blob`, y nada más.

**Consecuencias.**

- Subir imágenes funciona en un despliegue. Es la primera vez.
- **El navegador del panel puede hablar con `vercel.com`**, y eso es una ampliación real de la superficie: si algún día se colara un script en el panel, tendría un destino más al que hablar. Lo que lo acota es que el panel ya prohíbe todo lo demás —`script-src` con nonce y `strict-dynamic`— y que el origen es uno, no un comodín.
- **`connect-src` no se toca al encender la vista previa remota.** Son dos permisos distintos: a quién dejamos entrar en un iframe y a dónde dejamos que salga el navegador. Hay un caso que lo comprueba (T-197-3).
- `SPEC.md` §7.2 queda desactualizado en esa línea. **Se enmienda el documento**, no se deja que el código lo contradiga en silencio.

**Qué lo revertiría.** Que Vercel Blob deje de necesitar una conexión directa desde el navegador, o que el CMS abandone ADR-005. Mientras el fichero vaya del navegador a un tercero, esta directiva tiene que dejarlo salir.

---

## ADR-704 — El nombre lo propone el cliente y lo acepta el servidor (resuelve #199)

**Contexto.** `app/api/media/upload/route.ts` devolvía `pathname` desde `onBeforeGenerateToken`, con un comentario encima: _«El nombre generado. Lo que pidiera el cliente se ignora por completo»_.

**Era falso.** El tipo de `@vercel/blob@2.8.0` deja claro qué admite de vuelta esa función:

```
allowedContentTypes | maximumSizeInBytes | validUntil | addRandomSuffix
| allowOverwrite | cacheControlMaxAge | ifMatch   (+ tokenPayload, callbackUrl)
```

`pathname` no está. Lo devolvíamos y el SDK lo descartaba en silencio; el nombre real era el que el cliente pasaba a `upload(fichero.name, …)`, o sea el del fichero del usuario con sus espacios. `generarPathname()` se calculaba en cada subida y se tiraba.

**Cómo se descubrió.** Subiendo dos veces la misma imagen en el primer despliegue: `This blob already exists`. Con el UUID no podía pasar. El síntoma era una colisión; la causa, que la invariante no existía.

**Las salidas evaluadas.**

| Salida                                         | Por qué no                                                                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`addRandomSuffix: true`**                    | El SDK sí lo admite y arregla la colisión en una línea. Pero deja el nombre del fichero de quien edita dentro de una URL pública, y la invariante sigue sin existir |
| **Que el fichero pase por el servidor**        | Es lo que ADR-005 evita por el límite de cuerpo de una función serverless. Cambiaría un problema por otro mayor                                                     |
| **Pedir el nombre al servidor antes de subir** | Una vuelta más de red antes de cada subida, para acabar en el mismo sitio: el cliente sigue siendo quien se lo pasa al SDK                                          |

**Decisión.** El cliente compone el nombre con la forma de siempre —`media/AAAA-MM/<uuid>.<extensión>`— y **el servidor lo comprueba antes de emitir el token**. La forma vive en `cms/nombres-de-subida.ts`, fuera de la frontera `server-only` porque hacen falta los dos lados.

**La invariante cambia de enunciado, y conviene decirlo con precisión.** Ya no es «el servidor escribe el nombre» —el SDK no lo permite— sino **«nada que el servidor no acepte llega al almacén»**. Es más débil en la letra y equivalente en la práctica: sin token no hay subida, y el token no se emite si el nombre no encaja.

**Consecuencias.**

- Subir dos veces el mismo fichero funciona.
- El nombre del fichero de quien edita **deja de aparecer en una URL pública**. Se sigue guardando como etiqueta para la biblioteca, que es para lo que servía.
- La comprobación del UUID es estricta a propósito: cinco grupos con sus guiones. Una laxa —«algo hexadecimal»— aceptaría un nombre elegido a mano parecido, y entonces volvería a no comprobar nada.
- **El camino local de ADR-700 no cambia**: allí el fichero pasa por el servidor y el nombre lo sigue generando él.

**Qué lo revertiría.** Que `@vercel/blob` admita fijar el `pathname` desde el servidor. Entonces esto sobra y la invariante vuelve a su forma fuerte.

---

## ADR-705 — La fila la escribe quien sube, no el aviso de Vercel (resuelve #205)

**Contexto.** Desde M6, la fila de una imagen en la biblioteca la escribía **`onUploadCompleted`**: el aviso que Vercel manda a `/api/media/upload` cuando el objeto ya está en el almacén. Es lo que documenta el SDK y parecía lo correcto — el servidor confirmando lo que el servidor sabe.

**El síntoma.** Se subía una imagen y la biblioteca no la enseñaba. Recargando tampoco. Aparecía sola un rato después, o al salir de la pantalla y volver, lo que hizo que pareciera tres fallos distintos: primero caché de servidor, luego caché del enrutador (#203, real y arreglado), y aun así seguía.

**Lo que lo cerró fue medirlo**, no razonarlo. Un despliegue instrumentado con la cuenta de filas en cada render:

```
09:27:30  POST /api/media/upload            (token)
09:27:32  biblioteca renderizada · filas = 2   <- el router.refresh() del cliente
09:27:33  POST /api/media/upload            (el aviso escribe la fila 3)
09:28:13  biblioteca renderizada · filas = 3
```

Un segundo. El refresco salía **antes** que la escritura, así que refrescaba a la biblioteca de antes. Ninguna caché estaba implicada en esta última parte.

**Y hay algo peor que la carrera.** Ese aviso viaja por internet desde los servidores de Vercel hasta el nuestro. Si se pierde —despliegue en marcha, función fría que expira, un 500 nuestro— el fichero **se queda en el almacén y el CMS no se entera nunca**. No hay reintento que lo arregle desde aquí, y no había forma de detectarlo: para el CMS esa imagen no existió.

**Las salidas evaluadas.**

| Salida                                            | Por qué no                                                                                                                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Esperar al aviso antes de refrescar**           | No hay a qué esperar: el aviso no pasa por el cliente. Habría que sondear la biblioteca hasta que aparezca, y seguir sin saber cuándo rendirse                                 |
| **Sondear tras el refresco**                      | Tapa la carrera y no el aviso perdido. Y convierte una subida en varias peticiones, en el peor momento para el móvil de quien está subiendo                                    |
| **Reconciliar el almacén con la base cada tanto** | Arregla los dos casos y cuesta un trabajo periódico, permisos de listado del almacén y una decisión sobre qué hacer con lo huérfano. Es lo correcto **si esto vuelve a pasar** |

**Decisión.** La escribe **el cliente**, en cuanto `upload()` devuelve, con la action `media.register` — y el aviso de Vercel sigue llegando y sigue escribiendo. Los dos escriben lo mismo, `pathname` es único y la inserción es `onConflictDoNothing`: el segundo en llegar no hace nada ni falla.

**Lo que hace aceptable mover una escritura al cliente es que el servidor no se fíe de él.** La action exige sesión y comprueba, antes de insertar, que el `pathname` sea de los que genera el CMS y coherente con el tipo, y que la URL sea `https`, de nuestro almacén **por sufijo de host ya analizado** y termine en ese mismo `pathname`. Sin eso, cualquiera con sesión mete en la biblioteca una fila que apunta a donde quiera — y esa fila es la que el panel enseña y la que la landing sirve. Es la misma lección de ADR-704, en el mismo camino, que es lo que la hace preocupante.

**Consecuencias.**

- La imagen aparece al instante y sigue ahí al recargar.
- Una subida que llegue al almacén y no se pueda anotar **lo dice**, con un mensaje distinto del de «no se ha podido subir»: repetir la subida solo acumularía copias del mismo fichero.
- `sizeBytes` se guarda a 0 en esta fila. El tamaño lo sabe el aviso y aquí no se pide al cliente, porque sería un dato suyo sin contrastar en una fila que se enseña. Queda anotado en `docs/PENDIENTES.md`.
- **El camino local de ADR-700 no cambia**: allí el fichero pasa por nuestro servidor y la fila la escribe la misma petición.

**Qué lo revertiría.** Que el aviso deje de ser el único mecanismo por otra vía: una reconciliación periódica del almacén contra la base haría innecesaria esta escritura, y de paso resolvería lo huérfano que ya existe.

---

## ADR-800 — El cristal solo se compone sobre el fondo de la página, y por eso el contraste se sigue pudiendo calcular (resuelve #224)

**Contexto.** La dirección visual nueva (spec 11) pide superficies translúcidas. El repositorio tiene desde #219 una guarda que comprueba con la fórmula de WCAG cada pareja de texto sobre fondo que el panel usa, en los dos modos, y **esa guarda deja de ser cierta en cuanto una superficie es translúcida**: mide el color nominal de la ficha, y lo que ve una persona es la mezcla con lo que haya debajo.

El fallo que esto produce es de los que este proyecto persigue: la guarda seguiría en verde, seguiría pareciendo que el contraste está comprobado, y el texto podría estar en 4,3:1 sin que nadie se enterase. Una comprobación que mide lo que no se ve es peor que no tenerla, por lo mismo que un comentario que promete lo que el código no hace.

**Las salidas evaluadas.**

| Salida                                                     | Por qué no                                                                                                                                                                                                                  |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dejar la guarda como está**                              | Es la peor de todas y hay que nombrarla: sigue verde midiendo la ficha nominal, y el día que el cristal se aclare un punto nadie se entera. Pasaría a certificar un número que no existe en ninguna pantalla                |
| **Declarar las superficies de cristal fuera de la guarda** | Es la salida cómoda, y la que ofrecía el propio issue. Deja sin comprobar justo lo nuevo, que es donde está el riesgo: las superficies opacas nunca fueron el problema                                                      |
| **Medir el color real en un navegador**                    | Con Playwright se puede leer el píxel compuesto. Cuesta arrancar un servidor para una comprobación que hoy son milisegundos, y solo mide **las pantallas que el test recorra**: la que se olvide queda sin medir y en verde |
| **Renunciar a la translucidez**                            | Es renunciar a lo que se pidió                                                                                                                                                                                              |

**Decisión.** Se acota el fondo hasta que vuelva a ser calculable, y la guarda compone.

1. **Detrás de cualquier cristal del panel solo puede haber el fondo de la página** —el color base más el halo—. Nunca contenido arbitrario y **nunca una imagen**, que es el único fondo que no controlamos. La regla está en la spec 11 §3, con la tabla de dónde hay cristal y dónde no.
2. Ese fondo tiene por tanto **dos extremos, y los dos son fichas**: `--color-papel`, el punto más oscuro, y `--color-fondo-claro`, donde las dos manchas del halo se solapan.
3. La guarda compone `--color-cristal` con su `--opacidad-cristal` sobre **cada uno de los dos extremos** y exige 4,5:1 en ambos. En el peor caso, no en el medio.

**Consecuencias.**

- **La opacidad del cristal y la intensidad del halo dejan de ser parámetros libres.** Subir cualquiera de los dos aleja los extremos y tumba la guarda. Eso es la decisión, no un efecto colateral: al diseñar esta paleta, un halo un 40 % más intenso dejaba el texto terciario en **4,31:1** — por debajo de AA y sin diferencia visible en pantalla.
- **La opacidad tiene que estar en el CSS donde el test pueda leerla**, y por eso es una ficha (`--opacidad-cristal`) y no un número escrito dentro de la utilidad. Una utilidad con la opacidad incrustada dejaría a la guarda comprobando un valor que ya no se sirve.
- **El cristal no se puede apilar, y esto casi se cuela.** La premisa dice «detrás de un cristal solo hay el fondo de la página»; un botón de cristal dentro de una tarjeta de cristal tiene **otro cristal** detrás. Se escribió así —`BOTON_SUAVE` era translúcido, en cinco pantallas— y la guarda seguía verde, porque compone una sola capa. Medido: apiladas dos láminas en modo oscuro, `tinta-tenue` cae de 4,93:1 a **4,09:1**, por debajo de AA. Los controles pasan a superficie opaca, que además es lo que la spec 11 §3 ya decía, y hay un caso que lo impone sobre `cms/ui/estilos.ts`.
- **La regla «nada de cristal sobre una imagen» hay que sostenerla a mano.** No hay test que la imponga: lo que hay es la tabla de la spec y que la biblioteca de imágenes usa superficies opacas. Es el punto débil de este ADR, y se dice aquí en vez de dejarlo implícito. Nótese la diferencia con la de arriba: aquella se pudo convertir en guarda porque el cristal de un control se declara en un sitio conocido; esta depende de dónde se coloque un elemento en el árbol, que no se lee estáticamente.
- Las parejas opacas se siguen comprobando exactamente igual. Esto **añade** una comprobación, no sustituye ninguna.

**Qué lo revertiría.** Que aparezca una superficie de cristal cuyo fondo no se pueda acotar —cristal sobre la vista previa, por ejemplo—. Ahí la respuesta ya no es componer dos extremos: sería medir en un navegador, o poner bajo el texto una capa opaca propia y comprobar esa.

---

## ADR-801 — Lucide, y el criterio es la importación individual, no el catálogo (resuelve #224)

**Contexto.** El panel no tenía ninguna librería de iconos, y #224 pide sacarlos de una existente en vez de pegar SVG a mano. Hay tres candidatas razonables, y la tentación al elegir es contar iconos.

**Decisión.** `lucide-react`, por tres criterios en este orden:

| Criterio                   | Lucide                                                       | Heroicons  | Phosphor                          |
| -------------------------- | ------------------------------------------------------------ | ---------- | --------------------------------- |
| **Licencia**               | ISC, permisiva                                               | MIT        | MIT                               |
| **Importación individual** | Un módulo por icono, y `optimizePackageImports` lo reescribe | Sí         | Sí, pero el paquete es más pesado |
| **Trazo**                  | 1,5 px uniforme                                              | Más grueso | Seis pesos, más carácter          |

El tamaño del catálogo no entra en la decisión: las tres traen de sobra para un panel con cuatro secciones.

**Consecuencias.**

- **Entra una dependencia de tiempo de ejecución en el panel.** Es la primera de interfaz que se añade desde el editor de texto rico.
- **Hay que vigilar que no llegue a la landing**, que tiene presupuesto de 60 KB. Lo vigila un test (T-215-4) además del presupuesto de JavaScript, porque el presupuesto avisaría **después** de que el bulto ya esté dentro, y sin decir de qué es.
- **La importación con nombre es obligatoria y hay test.** `import * as Icons from 'lucide-react'` mete el índice completo, y es un cambio de una línea que ningún otro control detectaría.
- Los iconos viven en **un solo módulo** (`cms/ui/iconos.tsx`), no repartidos por los componentes: es lo que permite que la guarda mire un sitio, y que cambiar de librería sea tocar un fichero.

**Qué lo revertiría.** Que `optimizePackageImports` deje de reescribir el paquete y el índice entero empiece a entrar. Se vería en el presupuesto de JavaScript, no adivinándolo.

---

## ADR-802 — El acento y el estado «pendiente» comparten color, a propósito (resuelve #224)

**Contexto.** Una paleta de panel necesita cuatro papeles cromáticos distinguibles: publicado, pendiente, alarma y el acento de marca. Con verde para publicado y rojo para alarma, al acento le quedan el ámbar y los fríos. La paleta anterior eligió un acento oliva, que **colisionaba con publicado**; elegir ámbar lo hace colisionar con pendiente.

**Decisión.** El acento **es** el ámbar de pendiente, y eso no es una colisión sino el significado: en este panel, lo que pide atención y la acción principal son la misma cosa — publicar lo que está sin publicar. El dorado quiere decir «aquí te toca a ti».

El fondo azul-noche deja además al ámbar como el único color cálido de la pantalla, que es lo que lo hace visible sin tener que saturarlo.

**Consecuencias.**

- El panel se lee de un vistazo con tres señales: **dorado = te toca, jade = al día, coral = mal**. Es lo que pedía «elementos claros a simple vista».
- **La distinción no puede recaer solo en el color**, y aquí no recae: cada estado lleva su icono y su texto, que es además la regla de accesibilidad para quien no distingue esos dos tonos.
- **Se pierde poder pintar de acento algo que no sea accionable.** Un adorno dorado en una zona donde no hay nada que hacer contradiría la regla, y la regla vale más que el adorno.

**Qué lo revertiría.** Que el panel gane un estado nuevo que también pida atención y no sea publicar. Ahí harían falta dos ámbares o un color más, y la lectura de un vistazo se acabaría.

---

## ADR-803 — Se retira `--font-serif`, que apuntaba a una variable que no define nadie (resuelve #224)

**Contexto.** La spec 10 §6 fijaba «un serif para los titulares y la interfaz en el sans del sistema», servido con `next/font` desde nuestro dominio. Al escribir la spec 11 se fue a mirar cómo estaba puesto y **no estaba**: `--font-serif` apunta a `var(--fuente-titulares)`, que no la define ningún fichero del repositorio, así que resuelve al `Georgia` del final de la lista. Y `font-serif` no aparece en ningún componente.

O sea que el contraste tipográfico que la spec describía **no existió nunca en ninguna pantalla**, y nadie lo notó porque ese fallo se ve exactamente igual que la decisión de no usarlo.

**Decisión.** Se retira la ficha. La dirección nueva usa **una sola familia de interfaz** servida con `next/font`, con el peso como única variable de jerarquía: el serif editorial era coherente con «papel y tinta» y no lo es con el cristal, que pide letra de interfaz legible a tamaño pequeño sobre fondo translúcido.

**Consecuencias.**

- **Una ficha declarada que no usa nadie vuelve a ser detectable**, porque se añade un caso que lo exige (T-215-12). Sin él esto se repite: la forma en que una ficha muere no es rompiéndose, es quedándose sin usar mientras la documentación sigue prometiéndola.
- Se pierde el contraste serif/sans. No se pierde nada real, porque no estaba puesto.

**Qué lo revertiría.** Que la jerarquía por peso no baste para distinguir un titular de un párrafo. Se vería mirando el panel, que es exactamente donde no se vio esto durante dos entregas.

---

## ADR-810 — El rail es de iconos mudos, y eso deroga a medias la spec 11 §5 (resuelve #229)

**Contexto.** La spec 11 §5 dice, con estas palabras: «el icono acompaña al texto, no lo sustituye». La referencia visual que se pidió en #229 tiene un rail de iconos sin texto, y esa es justamente la pieza que hace que la pantalla se lea distinta: el menú deja de ocupar 208 px de ancho y la composición se puede repartir en bento.

O sea que hay que elegir entre una regla escrita hace dos días y lo que se pidió.

**Las salidas evaluadas.**

| Salida                                                | Por qué no                                                                                                                                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Mantener el texto en el menú**                      | Es no hacer lo que se pidió. El ancho del menú es la mitad del motivo por el que la composición no se parecía                                                                        |
| **Rail que se despliega al pasar el ratón**           | Un menú que cambia de tamaño solo empuja el contenido o lo tapa, y con el teclado hay que decidir qué lo abre. Mucho mecanismo para enseñar cuatro palabras                          |
| **Iconos mudos y ya**                                 | Es lo que hace la mitad de los paneles y es lo que la spec 11 prohibía con razón: la primera vez no se adivina, y para quien usa un lector de pantalla el enlace se queda sin nombre |
| **Rail con el texto debajo del icono, como el móvil** | Cabría, pero entonces el rail mide lo que medía el menú y no se ha ganado nada                                                                                                       |

**Decisión.** Rail de iconos, con tres condiciones que no son opcionales:

1. **Nombre accesible en cada enlace.** El texto no desaparece del documento: deja de estar pintado. Quien usa un lector de pantalla oye «Contenido».
2. **`title` nativo**, para que al pasar por encima se lea. No un tooltip propio: uno hecho a mano hay que hacerlo alcanzable por teclado, y el del navegador ya lo está.
3. **En el móvil no hay rail.** La barra inferior de #220 mantiene el texto bajo el icono, que es donde de verdad no se puede adivinar — la primera vez, con una mano y andando.

**Consecuencias.**

- **La spec 11 §5 queda derogada solo en el rail.** En los botones y las acciones el icono sigue acompañando al texto, y ahí no cambia nada. Está dicho en la spec 12 §4 para que nadie lea la 11 y crea que el rail la incumple por descuido.
- **Se pierde la primera vez en escritorio**: hay que pasar el ratón para saber qué es cada icono. Son cuatro secciones.
- **Hay un caso que exige el nombre accesible y el `title`** (T-216-2). Sin él, la condición que hace aceptable esta decisión se cae en el primer refactor y el rail se queda mudo de verdad.

**Qué lo revertiría.** Que el panel pase de cuatro secciones a ocho. Cuatro iconos se aprenden; ocho son una lista que hay que leer, y ahí el ancho ahorrado deja de compensar.

---

## ADR-811 — La paleta pasa a tierra cálido, y la arquitectura no se toca (resuelve #229)

**Contexto.** La referencia de #229 tiene fondo tierra oscuro y acento naranja. La paleta de #224 es azul-noche con latón.

**Decisión.** Se cambian **los valores** y nada más: las mismas fichas, los mismos dos bloques oscuros, la misma guarda de contraste sobre el color compuesto (ADR-800), el mismo acento compartido con «pendiente» (ADR-802).

El neutro se tiñe hacia el **hue del acento** —naranja— y no hacia un marrón cualquiera. Es lo que hace que el cristal se lea cálido y que el naranja no quede pegado encima de un fondo que no lo esperaba.

**Consecuencias.**

- **Esto es lo que #219 compró.** Cambiar la dirección de color entera es tocar `app/globals.css` y volver a pasar la guarda; los veintitrés componentes no se enteran. Es la segunda vez que se cobra esa inversión en tres días.
- **El margen sobre cristal queda en 4,97:1 en oscuro y 4,79:1 en claro**, ambos por encima de AA y ambos en `tinta-tenue`, que es la ficha que manda. El halo sube a 10/7 % en oscuro porque el naranja es más luminoso que el latón y el extremo claro se aleja menos.
- **Las 21 parejas opacas siguen pasando en los dos modos.** No se relajó ninguna comprobación para que entrara la paleta nueva: se ajustaron los valores hasta que pasaron.

**Qué lo revertiría.** Nada técnico: es una decisión de gusto de quien lo pide, y la arquitectura permite cambiarla otra vez sin tocar componentes.

---

## ADR-812 — Qué cuenta la gráfica de publicaciones, y qué no puede contar (resuelve #229)

**Contexto.** El bento de #229 pide una tarjeta con una serie temporal, como la de la referencia. **Este CMS no tiene analítica**: no hay visitas, ni usuarios activos, ni ventas. Rellenar ese hueco con números plausibles sería exactamente lo que este repositorio persigue.

Lo único con historia es `revisions`, y tiene tres propiedades que hay que tener delante antes de dibujar nada:

1. **La revisión solo se crea si ya había algo publicado** (ADR-402): la primera publicación de una entrada no genera ninguna.
2. Su `published_at` es `defaultNow()`, así que marca **cuándo se sustituyó**, no cuándo se publicó lo que guarda.
3. **Se podan a 20 por entrada** (`SPEC.md` §4).

**Decisión.** La serie es **las revisiones de la ventana, más la fecha de publicación de las entradas que no tienen ninguna revisión** — o sea, las publicadas una sola vez. Y la tarjeta se titula «Publicaciones» con su ventana escrita, no «actividad».

**Lo que esta serie no ve, y hay que decirlo antes de que alguien lo descubra creyendo que es un fallo:** si una entrada se publica por primera vez y **se republica dentro de la misma ventana**, la primera publicación no aparece. Su fecha no está registrada en ninguna parte del esquema — no es que la consulta la ignore, es que no existe.

**Consecuencias.**

- **Puede subcontar, nunca sobrecontar.** De los dos lados en los que se puede fallar, es el que no infla.
- **Con más de 20 republicaciones de una entrada en la ventana, la poda se lleva las viejas.** Con el ritmo de una landing es improbable; queda escrito porque «improbable» y «no pasa» no son lo mismo.
- **Hay un caso sobre datos conocidos** (T-216-3), y cubre en particular la entrada publicada una sola vez, que es la que se sale de `revisions` y la que una implementación ingenua se dejaría.
- La consulta vive en `cms/core/`, no en una action: **leer no es mutar**, y ese límite ya tuvo que corregirse una vez (#97, `readSettings`).

**Qué lo revertiría.** Que el esquema empiece a registrar cada publicación con su fecha — una tabla de eventos, no de revisiones podadas. Ahí la serie sería exacta y esta nota sobraría.

---

## ADR-813 — El panel usa toda la ventana, y el techo de lectura de #190 se retira (resuelve #229)

**Contexto.** El panel vivía dentro de un techo de 1152 px centrados, puesto en #190 con un motivo real: una línea de texto de 1900 píxeles obliga a barrer la cabeza de un lado a otro para leerla.

La valoración de quien lo pidió fue que **sobra espacio a los lados, y que eso no conviene para el tipo de ediciones que se hacen aquí**. Medido en una ventana de 1920: el techo dejaba **casi cuatrocientos píxeles muertos a cada lado**, en una herramienta que existe para editar.

**El error de #190 no era el techo: era dónde se aplicaba.** Un límite de medida de línea protege la _prosa_; aplicarlo al contenedor entero encoge también la vista previa, los formularios y las listas, que no son prosa y que ganan con el ancho.

**Decisión.** El contenedor ocupa la ventana entera, con su margen. Lo que sustituye al techo es acotar la medida donde de verdad hay texto que leer. `esPantallaDeAnchoCompleto()` y su caso T-190-6 **se retiran**: sin dos comportamientos que distinguir, la función no decide nada.

**Consecuencias.**

- **La vista previa del editor pasa a ser útil de verdad.** Era la mitad de un contenedor de 1152; ahora es la mitad de la pantalla.
- **Se pierde el caso T-190-6**, que protegía de ensanchar el panel entero por descuido. Deja de tener sentido porque ensanchar el panel entero es ahora la decisión, no el descuido — pero conviene decir que se retira una guarda y no fingir que sobraba.
- **Una lista muy ancha separa mucho el nombre de su estado.** Se acepta: en la lista de secciones el nombre va a la izquierda y el estado a la derecha, alineados en columna, que es como se lee una tabla.

**Qué lo revertiría.** Que aparezca una pantalla de prosa larga —la ayuda, un registro de cambios en texto—. Ahí hace falta el límite de medida, y va en esa pantalla, no en el armazón.

---

## ADR-814 — El vidrio pasa a láminas que oscurecen sobre un fondo con luces (amplía ADR-800, resuelve #229)

**Contexto.** Con la dirección de #224 el vidrio no se veía. Dicho con precisión: **una lámina translúcida sobre un fondo liso se ve igual que una opaca**, porque no hay nada que desenfocar. Y la petición fue justamente que se notara más, «agregando algo de fondo con lo que se pueda notar que los elementos son vidrio».

El primer intento fue el obvio: subir las manchas del fondo manteniendo el cristal claro. **No funciona, y está medido.** Con manchas de verdad detrás, el texto terciario sobre una lámina clara cae a 4,07:1 con el cristal al 8 % y a 3,34 al 16 %. Por debajo de AA en las cinco combinaciones que se probaron: no era cuestión de afinar, la dirección estaba equivocada.

**La salida.** Lo que hace el vidrio ahumado de verdad: **la lámina oscurece lo que hay detrás** en vez de aclararlo. Así las luces del fondo se ven atenuadas —que es exactamente lo que se lee como vidrio— y el texto claro encima **gana** contraste en vez de perderlo. Con ese modelo el peor caso sube a 4,88:1 con luces cuatro veces más fuertes que las de #224.

En el modo claro la lámina aclara, por lo mismo al revés.

**Y una segunda capa.** La composición pasa a tener un **contenedor grande** que envuelve el panel y, dentro, las tarjetas. Son dos láminas apiladas, así que **ADR-800 se amplía**: la guarda deja de componer una capa y compone **la pila declarada** —fondo, contenedor, tarjeta— sobre los dos extremos del fondo. Componer una sola sería el mismo fallo que ADR-800 vino a evitar, un nivel más abajo.

**Consecuencias.**

- **Las luces del fondo dejan de ser decoración**: son la mitad del efecto, y sus opacidades entran en el cálculo del extremo del fondo. Subirlas aleja ese extremo y tumba la guarda, que es lo que tiene que pasar.
- **El filo del borde necesitó ficha propia.** Salía de `--color-lamina`, y en oscuro esa es oscura: el «filo» se pintaba como una sombra y las tarjetas no se distinguían del contenedor. Se vio en una captura, no leyendo el CSS.
- **La regla de ADR-802 se mantiene**: el vidrio no se apila más de lo declarado, y los botones, campos y avisos siguen sobre superficie opaca.
- **Hay más `backdrop-filter` en pantalla** —el contenedor grande lo lleva a tamaño completo—. Es lo que había que vigilar, y Lighthouse sigue verde en CI.

**Qué lo revertiría.** Que el listón de rendimiento se resienta en una máquina lenta de verdad. Lo que hay medido es CI; un portátil de hace seis años no está probado.

---

## ADR-815 — En modo claro el acento es celeste, y deja de compartir color con «pendiente» (acota ADR-802, resuelve #231)

**Contexto.** ADR-802 decidió que el acento **es** el ámbar de «cambios sin publicar», con un motivo bueno: en este panel lo que pide atención y la acción principal son la misma cosa —publicar lo que está sin publicar— y el dorado quiere decir «aquí te toca a ti».

La petición de #231 es que el modo claro use celeste. Eso rompe esa unión en un modo y no en el otro, así que hay que decidirlo en vez de dejar que pase.

**Decisión.** En claro, **la marca y la acción principal son celestes; «pendiente» se queda ámbar**. En oscuro los dos siguen siendo el mismo naranja.

Lo que lo hace defendible y no un capricho: **el ámbar significa el estado, no la marca**. ADR-802 unió las dos cosas aprovechando que coincidían; separarlas no quita significado a ninguna — el estado sigue teniendo su color de aviso, y la acción gana uno propio que contrasta con el papel cálido.

**Consecuencias.**

- **Los dos modos dejan de ser uno el negativo del otro.** El claro es frío sobre papel cálido y el oscuro es cálido sobre tierra. Es más carácter y también más que mantener: cualquier ficha nueva hay que pensarla dos veces, una por modo.
- **La regla «no confiar solo en el color» sigue cubierta**: cada estado lleva su icono y su texto, que era ya la razón por la que ADR-802 podía permitirse el color compartido.
- **Las luces del fondo acompañan al acento** en cada modo. No es decoración: entran en el cálculo del extremo del fondo, y por eso hubo que recalcular el claro entero.
- Las 21 parejas opacas y las dos pilas de vidrio siguen pasando en los dos modos, con el peor caso del claro en 4,68:1.

**Qué lo revertiría.** Que el panel gane un segundo estado que también pida acción. Ahí el celeste y el ámbar tendrían que convivir con un tercero, y la lectura de un vistazo —que es lo que ADR-802 protegía— se acabaría igual.

---

## ADR-820 — El movimiento se declara una vez y se usa por nombre (resuelve #239)

**Contexto.** Se pidió que las interacciones tuvieran pequeñas animaciones, «para que se sienta
más cómodo y premium». El panel ya tenía movimiento: `transition` suelto en **veintisiete**
sitios, cada uno heredando la duración por defecto de Tailwind.

**Decisión.** Tres duraciones (90, 140, 220 ms), una curva, cuatro utilidades con nombre en
`app/globals.css`. Ningún componente declara duración ni curva propias, y hay una guarda que lo
comprueba fichero a fichero.

**A cambio de qué.** De poder afinar una pantalla concreta. Si algún día una animación necesita
250 ms por un motivo real, hay que añadir una ficha y justificarla, no escribirla ahí. Ese roce es
deliberado: es lo que impide volver a los veintisiete valores distintos.

**Y por qué esto es lo que se pidió.** Lo que hace que una interfaz se sienta cara no es la
cantidad de movimiento, es que todo se mueva igual. Quince animaciones bien hechas y distintas se
sienten desordenadas; cuatro repetidas se sienten de una pieza.

## ADR-821 — Solo se anima lo que no cuesta maqueta, y hay una guarda porque el error es invisible (resuelve #239)

**Contexto.** Animar `height` y animar `transform` producen la misma imagen. La diferencia es que
lo primero obliga al navegador a recalcular la maqueta de la página en cada fotograma.

**Decisión.** Se anima `transform`, `opacity`, colores y bordes. Nada más. Un test lee
`app/globals.css` y falla si aparece una propiedad de la lista prohibida en una transición o en un
bloque de fotogramas.

**A cambio de qué.** De algunas animaciones que serían más fáciles con la propiedad directa —
desplegar un acordeón con `height` es una línea; con `transform` hay que medir. Cuando llegue ese
caso, la respuesta es medir.

**Por qué una guarda y no una nota.** Porque el fallo **no se ve**: no en el diff, no en la
pantalla, no en la revisión. Aparece semanas después como una caída del rendimiento en Lighthouse
—que va en CI y bloquea el merge— sin nada que la ate a la animación que la causó.

## ADR-822 — La escala al pulsar es para lo que tiene tamaño de botón; lo ancho responde con color (resuelve #239)

**Contexto.** `pulsable` hunde un 2 % lo que se está pulsando. Se aplicó a todo lo pulsable,
incluidas las filas de la lista de secciones del panel de inicio.

**Decisión.** Los elementos que cruzan la pantalla —filas de lista, campos— no escalan: responden
cambiando el fondo. La escala se queda en botones y tarjetas.

**Cómo se vio.** **Capturando el estado pulsado**, no leyendo el código. En una fila de 1250 px, un
2 % son unos veinticinco: los bordes se meten hacia dentro y la fila pulsada se desalinea de las
de arriba y abajo. Se lee como un salto de maqueta, que es justo lo contrario de lo que la
animación pretendía transmitir. En el código las dos cosas eran la misma clase.

**A cambio de qué.** De una regla más que recordar. Está escrita en la spec 15 §3 y junto a la
fila que la motivó, porque una regla que solo vive en un ADR no la lee quien escribe la próxima
pantalla.

---

## ADR-910 — Salir cierra **todas** las sesiones de esa persona (resuelve #249)

**Contexto.** «Salir» borraba la cookie de sesión, y eso no basta. Cada lectura de sesión de Auth.js la **reemite**: está en `lib/actions/session.js` de `@auth/core`, que reencoda el JWT y lo vuelve a poner en cada petición, sin throttling. Comprobado con una sonda: un `GET /admin` responde con `set-cookie` y un valor nuevo.

Así que cualquier petición en vuelo al pulsar «Salir» puede llegar **después** del borrado y devolver la cookie a su sitio. El panel deja varias en vuelo, porque Next prefetcha los enlaces del menú.

No es teórico: el caso T-208-3 falló **2 veces de 140** con la cookie presente tras salir, `/admin` respondiendo 200 y el panel en pantalla. Lo que eso significa fuera de la suite es que alguien pulsa «Salir», ve la pantalla de acceso, se levanta de un ordenador compartido — y la sesión sigue viva.

**Decisión.** Salir sube `password_version`, que es el mecanismo de ADR-301. Una cookie resucitada lleva el `pwdV` viejo y `isSessionStillValid` la rechaza en la petición siguiente.

**El borrado de la cookie sigue estando.** Esto no lo sustituye: lo hace fiable. Sin el borrado, cerrar sesión dejaría de funcionar en el caso normal; sin esto, funciona el 98 % de las veces, que en una puerta es no funcionar.

**A cambio de qué.** De que salir en un dispositivo cierre la sesión **en todos**. Es la consecuencia real y no se puede acotar: con sesión en JWT y sin tabla de sesiones (ADR-004), el único contador que existe es por usuario, no por sesión.

Se acepta, y no solo por resignación: en un CMS que se usa desde ordenadores compartidos, «salir cierra todo» es la lectura que no sorprende a nadie por el lado peligroso. Sorprende por el lado inofensivo — volver a entrar en el otro dispositivo.

**Qué lo revertiría.** Que haga falta distinguir sesiones: un claim `jti` por sesión y una lista de las revocadas. Eso es una tabla nueva y un trabajo periódico de poda, y son muchas piezas para una asimetría que hoy no molesta a nadie.

---

## ADR-920 — La guía de despliegue se queda en texto, sin capturas (resuelve #157)

**Contexto.** `SPEC.md` §9 pedía que `docs/SETUP.md` llevara capturas, con una meta detrás: quince minutos sin tocar una terminal. La guía está completa como texto y las imágenes nunca se hicieron, porque exigen desplegar de verdad y fotografiar cada pantalla.

**Decisión.** No se hacen. La línea de §9 queda enmendada.

**El motivo no es el coste de hacerlas, es el de mantenerlas.** Todas las pantallas que habría que fotografiar son **de otros**: Vercel, Neon, el almacén de Blob. Esas interfaces cambian sin avisarnos, y una captura desfasada no envejece como un texto desfasado: el texto dice «busca el botón de importar» y sigue orientando aunque haya cambiado de sitio; la captura enseña un botón que ya no existe y **manda a buscar lo que no está**. Miente con más seguridad que el texto.

Y no hay forma de detectarlo: ninguna guarda de este repositorio puede saber que Vercel movió un botón.

**A cambio de qué.** De que reconocer una pantalla sea más lento que verla. Se acepta porque la guía nombra cada campo y cada botón por su etiqueta, que es lo que se busca con los ojos en la pantalla de al lado.

**Qué lo revertiría.** Que alguien se atasque en un paso concreto de la guía. Ahí la captura de **ese** paso vale su mantenimiento, y son una o dos, no las quince que pedía la línea original.

---

## ADR-921 — La web que vive fuera no convierte esto en multi-sitio (resuelve #176)

**Contexto.** `SPEC.md` §0 dice: «No es headless multi-sitio: un despliegue = una landing = un CMS». ADR-701 dejó después que la web a la que alimenta el CMS **viva fuera** del despliegue, y #176 preguntó si eso contradice §0 — o si el producto que se quiere es, de hecho, headless multi-sitio.

**Decisión.** **No lo es, y §0 se queda como está.** Lo que ADR-701 movió es _dónde se pinta_ la web, no _cuántas_ hay.

La cuenta de §0 sigue intacta: un despliegue sigue sirviendo **un** conjunto de contenido, con **un** `cms.config.ts`, **una** base de datos y **un** equipo de personas. Que el HTML lo genere otro proyecto no añade un segundo sitio a este despliegue; lo que hace es separar el renderizado del contenido, que es una frontera distinta de la que §0 declara.

Un CMS multi-sitio de verdad es otra cosa: varios espacios de contenido aislados dentro del mismo despliegue, con permisos por espacio y claves que no se pisan. Nada de eso existe aquí, y ADR-001 lo descartó con su motivo.

**Y hay una consecuencia que ya está en el código, que es lo que hace verificable esta decisión:** con la web fuera, este despliegue deja de servir una web propia — `/` lleva al panel y el sitemap se queda vacío (spec 14, #248). Si esto fuera multi-sitio, la raíz tendría que elegir **cuál** de los sitios enseñar. No tiene que elegir porque no hay más que uno.

**A cambio de qué.** De que quien quiera dos landings tenga que desplegar dos veces. Es lo que ADR-001 ya aceptaba, y el coste sigue siendo el mismo: dos despliegues, dos bases, dos paneles.

**Qué lo revertiría.** Que haga falta un segundo espacio de contenido **dentro** del mismo despliegue. Eso sí rompe §0 y no se resuelve con un ADR: cambia el esquema, los permisos y las claves.

---

## ADR-930 — La configuración se valida con el esquema de los ajustes, y falla al arrancar (resuelve #243)

**Contexto.** `SETTINGS_SCHEMAS.site` exige `siteName` no vacío y de 120 caracteres como mucho. Ese esquema gobierna lo que se guarda desde la pantalla de ajustes. El valor **por defecto** —el que se usa mientras nadie ha guardado nada— salía de `cms.config.ts` y no pasaba por él, así que un `siteName: ''` se aceptaba y llegaba a `readSettings('site')` como si fuera válido.

La misma cadena estaba prohibida por un camino y permitida por el otro.

**La decisión no es «validar»: eso ya lo pedía el issue. La decisión es _cuándo falla y cómo_.** Había dos salidas con coste:

- **Lanzar** convierte una errata de configuración en un sitio que no arranca.
- **No lanzar** —tolerar y sustituir por algo— deja el problema donde estaba, con la incoherencia viva y ahora además silenciada.

**Decisión: lanzar, y hacerlo en `defineConfig`.**

El motivo de que el coste sea aceptable es _dónde_ se lanza. `defineConfig` corre al cargar `cms.config.ts`, o sea al arrancar el proyecto que monta el CMS sobre su landing: quien ve el error es **quien acaba de escribir la línea mala**, con el nombre del campo delante. No es un despliegue que se cae en producción por una errata vieja; es `pnpm dev` que no arranca el primer día.

Y no es un modo de fallo nuevo: `defineConfig` ya lanza `ConfigError` por claves con punto, esquemas mal formados, `titleField` inexistente y colisiones entre singletons y colecciones. Un `siteName` vacío entra en esa misma familia.

**Lo que lo hace verificable y no una intención.** Se valida con `SETTINGS_SCHEMAS.site.shape.siteName`, **el mismo objeto** que valida al guardar. Una comprobación escrita a mano —`length > 0`— habría pasado por buena y habría vuelto a divergir en cuanto cambiara el máximo. Hay un caso (T-243-2) que recorre seis cadenas por los dos caminos y exige que los dos den la misma respuesta.

**A cambio de qué.** De un módulo nuevo, `cms/core/esquemas-de-ajustes.ts`. `settings.ts` importa `cms.config.ts`, que importa `config.ts`: para que `config.ts` use el esquema sin un ciclo, el esquema tiene que bajar a una hoja. Es un fichero que existe solo por eso, y lo dice en su cabecera.

**Qué lo revertiría.** Que alguien necesite arrancar con una configuración a medias a propósito — un `siteName` vacío mientras prepara el sitio. Hoy eso no tiene sentido: el nombre es obligatorio en la pantalla de ajustes desde M4.

---

## ADR-940 — Una construcción de vista previa no migra, salvo que se le diga (resuelve #254)

**Contexto.** ADR-702 aplica las migraciones **al construir**, y ese es su acierto: la construcción pasa una vez por despliegue, tiene las variables delante y puede fallar sin dejar nada a medias.

Lo que no miró es de quién es la base. Vercel le da a los despliegues de vista previa **las mismas variables que a producción** salvo que se configure otra cosa, y la decisión de migrar era «¿hay `DATABASE_URL`? pues migro». De ahí se sigue que **una rama con una migración nueva la aplica a la base de producción al construirse** — antes de que nadie revise el PR, y aunque el PR acabe cerrándose sin mergear.

No llegó a pasar porque las últimas ramas no traían migraciones. La próxima lo habría hecho.

**Decisión.** Con `VERCEL_ENV=preview` no se migra. Encenderlo es explícito: `PREVIEW_MIGRATIONS=1`.

**Y el sentido del interruptor es la decisión, no un detalle.** Al revés —migrar salvo que alguien lo apague— deja el estado peligroso como predeterminado, que es exactamente el fallo que esto viene a quitar. Quien olvide configurar algo tiene que quedarse en el lado seguro.

El valor es `'1'` exacto: `'true'`, `'0'` o una cadena vacía **no** encienden. Son lo que queda al declarar una variable en un panel y dudar, y ninguno debe encender algo que escribe en producción.

**A cambio de qué.** De que una vista previa de una rama con migraciones nuevas corra contra un esquema viejo y falle. Eso es correcto y es lo que se quiere: **falla la vista previa, que es donde hay que mirar, en vez de mutar la base de todos en silencio.**

Y hay una salida para quien la quiera bien: dar a las vistas previas su propia base —una rama de Neon vale— y poner `PREVIEW_MIGRATIONS=1`. Esa parte es configuración del despliegue y no código, y está en `docs/SETUP.md`.

**Lo que no cubre.** Un despliegue que no sea Vercel no define `VERCEL_ENV`, así que allí no cambia nada: se migra como antes. No es un descuido — no hay una señal genérica de «esto es un ensayo» y no me invento una; quien despliegue en otro sitio decide qué variables ve cada entorno.

**Qué lo revertiría.** Que aparezca una forma fiable de saber que la base de destino **no** es la de producción. Con eso, la comprobación sería sobre el destino y no sobre el entorno, que es más preciso.

---

## ADR-1000 — El destino del aviso se configura por entorno, no desde el panel (resuelve #282, aplica #283)

**Contexto.** El aviso al publicar necesita saber a dónde mandar el POST y con qué secreto firmarlo. Strapi —que es de donde viene la idea— lo configura desde su panel: una pantalla con varios webhooks, cada uno con su URL y sus cabeceras. Es cómodo y es lo que la gente espera.

**Las salidas evaluadas.**

| Salida                               | Por qué no                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pantalla de ajustes, como Strapi** | Convierte «a qué dirección sale una petición desde nuestro servidor» en algo que cambia cualquiera con una sesión de administrador. Eso es un SSRF con formulario: quien consiga una sesión elige a qué host interno hablamos y qué le contamos. Y el secreto acabaría en la tabla `settings`, en texto plano, junto al nombre del sitio |
| **Varios destinos**                  | ADR-921 dice que la web que vive fuera no convierte esto en multi-sitio. Varios destinos es la primera pieza de multi-sitio, montada por la puerta de atrás                                                                                                                                                                              |
| **Entorno, un solo destino**         | Lo elegido                                                                                                                                                                                                                                                                                                                               |

**Decisión.** Dos variables de entorno, `WEBHOOK_URL` y `WEBHOOK_SECRET`. Un destino. **Sin las dos, la fase no existe**: no sale una petición, no se audita nada, y publicar tarda lo que tarda hoy.

Es exactamente el mismo criterio que ADR-701 aplicó a `PREVIEW_ORIGINS`, y por el mismo motivo escrito allí: _«esta lista decide quién puede leer contenido sin publicar; un ajuste en la base de datos lo puede cambiar cualquiera con una sesión de administrador. Una variable de entorno solo la cambia quien despliega.»_ Aquí la frase es «a quién le hablamos y con qué credencial», que es la misma clase de decisión.

**Y las dos o ninguna.** Con una sola puesta, la fase se apaga **y se dice por consola**. Media configuración funcionando y la otra media callada es peor que nada: quien puso la variable creía estar encendiendo algo.

**A cambio de qué.** De que cambiar el destino exija un redespliegue, y de que quien no toca variables de entorno no pueda usar esto. Es el mismo precio que ya se paga por la vista previa remota, y quien despliega en Vercel lo hace desde un formulario.

**Qué lo revertiría.** Que hiciera falta más de un destino de verdad —no «por si acaso»—. Entonces la conversación no es «entorno o panel», es una tabla de destinos con su modelo de permisos, y eso es una fase con su propio ADR.

---

## ADR-1001 — La firma del aviso usa un secreto propio, no `APP_SECRET` (resuelve #282)

**Contexto.** Ya hay un secreto de aplicación. `APP_SECRET` firma con HMAC-SHA256 los tokens de vista previa, los de bootstrap del primer administrador y los de reinicio de contraseña (`cms/security/tokens.ts`). Reutilizarlo para firmar el aviso sale gratis: la función ya está escrita y el despliegue ya lo tiene puesto.

**Por qué no.** Porque **el secreto del aviso tiene que salir de casa**. La web de destino lo necesita para verificar que el POST viene de nosotros; sin dárselo, la firma no sirve para nada.

Y `APP_SECRET` es lo único que separa a un desconocido de crear el primer administrador. `signToken('setup', …)` no comprueba nada más que la firma y el propósito, y el propósito va **dentro** de la firma. Quien tenga el secreto se fabrica un token de setup válido.

O sea que compartir `APP_SECRET` con la web de destino sería regalarle, de propina, la capacidad de tomar el CMS. Y no solo a ella: a cualquiera que lea la configuración de esa web, que ya no es un sitio que controlemos.

**Decisión.** `WEBHOOK_SECRET`, propio, con el mismo suelo de 32 caracteres que §7.3 le pone a `APP_SECRET` y por el mismo motivo. Uno corto se adivina, y entonces cualquiera puede avisar a la web de destino.

**Lo que se firma es `"<ts>.<cuerpo>"`, no solo el cuerpo.** Si el `ts` viajara únicamente en la cabecera, se podría reenviar un aviso capturado cambiándole la fecha y la firma seguiría cuadrando: la ventana anti-replay del receptor no protegería de nada. Es el esquema de siempre y no se inventa nada.

**Consecuencias.**

- Una variable más que explicar en `docs/SETUP.md` y en `.env.example`. Se acepta: la alternativa es un secreto que abre dos puertas.
- El aviso **no se sigue por redirecciones** (`redirect: 'manual'`). Una redirección en un POST firmado mandaría la cabecera de firma y el cuerpo entero al destino nuevo; quien controle un redirector abierto en el dominio configurado se lleva un sobre firmado válido. Un 3xx se trata como fallo y sin reintento.

**Qué lo revertiría.** Nada razonable. Si algún día el aviso dejara de salir de la aplicación —un consumidor interno—, entonces no haría falta secreto ninguno, no reutilizar el otro.

---

## ADR-1002 — Un aviso agrupado, con `tags` ya elevados a lo que se puede pedir (resuelve #282)

**Contexto.** `publishAll` publica hasta cien entradas en una llamada. Avisar dentro del bucle serían cien POST a la web de destino, cien veces la misma orden de repedir, desde una función serverless que tiene un límite de duración.

**Y hay un segundo problema, más sutil, que es el que de verdad decide este ADR.** Un elemento de colección se publica con la clave `testimonials.a1b2`. Pero `GET /api/content/testimonials.a1b2` responde **404**: esa clave no está declarada en `cms.config.ts`. Lo único que la web puede pedir es la colección entera.

Así que mandar el tag del elemento sería mandar algo **inservible**: quien lo recibiera revalidaría una dirección que no existe, y su lista seguiría enseñando el texto viejo sin un solo error por medio.

**Eso ya pasó, dentro de casa, y está en el repositorio.** Es #116: `publish` invalidaba `content:testimonials.a1b2` y la landing leía la lista bajo `content:testimonials`, así que quien publicaba el cambio de un testimonio veía «Publicado ✓» y su web seguía igual. **Y el test de entonces pasaba**, porque espiaba que se llamara a `revalidateTag` con el tag de la entrada — que es correcto para un singleton.

**Decisión.** El sobre lleva dos listas y no una:

- **`claves`**, el detalle de lo que se tocó, entrada por entrada, con su tipo.
- **`tags`**, esa misma lista **deduplicada y elevada al nivel de lo que se puede pedir**. Un elemento de colección aporta el tag de su colección, y varios elementos de la misma colección aportan uno solo.

Y un aviso por operación, no por entrada: `publishAll` de cien entradas manda **un** POST con cien claves.

**`tags` se filtra además por `cms.config.ts`.** Una fila puede tener un `type` que la configuración ya no declara —es el caso de ADR-404: se quita una sección del código y sus filas siguen en la base de datos—. Su tag saldría igual y la web pediría una clave que da 404. Se filtra con la misma pregunta que hace la ruta, para que no puedan discrepar.

**A cambio de qué.** De que quien reciba el aviso no pueda saber, mirando `tags`, **qué** elemento de la colección cambió. Para eso está `claves`. La separación es deliberada: `tags` es lo accionable y `claves` lo informativo, y mezclarlas es cómo se acaba revalidando una dirección que no existe.

**Qué lo revertiría.** Que `/api/content/:key` empezara a servir elementos sueltos de una colección. Entonces el tag del elemento sí sería pedible y la elevación sobraría.

---

## ADR-1003 — Publicar no falla porque el aviso falle; un reintento y sin cola (resuelve #282)

**Contexto.** Cuando el aviso se manda, la publicación ya está escrita y confirmada en la base de datos. La pregunta es qué hacer si la web de destino no contesta.

**Las salidas evaluadas.**

| Salida                                   | Por qué no                                                                                                                                                                                |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Que publicar falle si el aviso falla** | Convierte una publicación correcta en un error por algo que no depende de nosotros ni del editor. Y el editor no puede hacer nada al respecto: el destino es configuración del despliegue |
| **Esperar al aviso antes de responder**  | Hasta cuatro segundos de espera —dos intentos con su plazo— mirando un botón, por una red que no es la nuestra                                                                            |
| **Una cola con reintentos diferidos**    | Es lo robusto de verdad. Necesita una tabla de salida y quien la vacíe: un cron. Es una fase entera, no un añadido a `publish`                                                            |
| **`after()`, un reintento, y auditar**   | Lo elegido                                                                                                                                                                                |

**Decisión.** El aviso se manda con `after()` de Next: **después** de haberle respondido al editor. Dos segundos de plazo por intento, y un reintento **solo si el fallo puede ser transitorio**:

| Respuesta del destino | ¿Se reintenta? | Por qué                                                                                                         |
| --------------------- | -------------- | --------------------------------------------------------------------------------------------------------------- |
| Red caída, timeout    | **Sí**         | Es lo que un reintento arregla                                                                                  |
| 5xx                   | **Sí**         | Un fallo del otro lado que puede pasarse solo                                                                   |
| 4xx                   | **No**         | Su configuración está mal —firma, ruta, secreto—. Repetir no la arregla, y le duplica el trabajo de rechazarnos |
| 3xx                   | **No**         | Ver ADR-1001: no se sigue la redirección                                                                        |

**El reintento manda el mismo sobre, con el mismo `id`.** Así quien lo reciba puede descartar el duplicado en vez de revalidar dos veces.

**Y la consecuencia hay que decirla entera: si el destino está caído los dos intentos, ese cambio no se avisa nunca.** La web se queda con lo viejo hasta la siguiente publicación. No hay entrega garantizada, ni orden, ni «exactamente una vez». Lo que hace que eso sea soportable es que **volver a pedir es idempotente**: dos avisos aplicados dos veces, o al revés, dejan a la web con lo publicado de ahora.

**Lo que compensa el silencio.** Un `after()` que falla no lo ve nadie mirando la pantalla, y este repositorio persigue los fallos silenciosos en todo lo demás. Por eso el resultado **se audita siempre** —`webhook.enviado` o `webhook.fallido`, con el código y el número de intentos— y por eso el panel lo va a enseñar (#286). Una entrada de auditoría que solo se puede leer consultando la base a mano es, en la práctica, un fallo silencioso con papeleo.

**Qué lo revertiría.** Que la pérdida de avisos resultara ser un problema real y no teórico. La salida ya está escrita —la cola con su tabla de salida y su cron— y está anotada en `PENDIENTES.md`, no en un comentario.

---

## ADR-1004 — El `?v=` del aviso, y por qué no se baja el `s-maxage` (resuelve #282)

**Contexto.** Esto es lo que casi convierte la fase entera en algo que no funciona, y no se vio hasta leer la ruta.

`GET /api/content/:key` responde con `Cache-Control: public, s-maxage=60, stale-while-revalidate=300`. Eso lo sirve **la CDN que hay delante del despliegue**, no la caché de datos de Next: `revalidateTag` no la toca. Así que la secuencia sin arreglar es:

1. Alguien publica. El aviso llega a la web de destino en menos de un segundo.
2. La web, obediente, vuelve a pedir `/api/content/hero`.
3. **La CDN le devuelve la copia de hace cuarenta segundos.**
4. Quien lo montó concluye que el webhook no sirve, y tarda una tarde en saber por qué.

Un aviso que entrega eso es peor que no tener aviso: hace perder el tiempo prometiendo lo que no cumple.

**Las salidas evaluadas.**

| Salida                                                | Por qué no                                                                                                                                                                               |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bajar `s-maxage` a 0**                              | Castiga a **todas** las visitas de todas las webs para arreglar un caso que solo ocurre justo después de publicar. La caché de un minuto está ahí porque sirve, y la fija `SPEC.md` §5.3 |
| **Que el receptor mande `Cache-Control: no-cache`**   | No vale: la CDN sirve por la cabecera de **la respuesta**, no por lo que pida el cliente                                                                                                 |
| **Purgar la CDN por API al publicar**                 | Nos ata a un proveedor concreto. Hoy es Vercel; el día que no lo sea, esto es código muerto que parece vivo                                                                              |
| **El sobre lleva `ts`, y el receptor pide `?v=<ts>`** | Lo elegido                                                                                                                                                                               |

**Decisión.** El sobre lleva `ts` en milisegundos y el contrato es pedir `/api/content/<key>?v=<ts>`. Una query distinta es una entrada de caché distinta, así que esa petición no acierta en la copia vieja y llega al origen. **La ruta ignora el parámetro** —solo lee `params.key`—, así que la respuesta es idéntica byte a byte a la de siempre, con el mismo `Cache-Control`.

**Y de paso resuelve el desorden.** Dos publicaciones seguidas pueden llegar en cualquier orden. Un `?v=` viejo tampoco acierta en caché, así que trae el dato de ahora: aplicar los avisos al revés deja a la web con lo publicado, no con lo anterior.

**A cambio de qué.** De que cada aviso genere una entrada de caché nueva que nadie volverá a usar. Es una entrada por publicación, no por visita, y las CDN expulsan lo frío solas.

**Y hay un coste que no es nuevo pero conviene tener escrito:** cualquiera puede pedir `?v=` con un valor al azar y pasar de largo de la caché hasta el origen. Eso ya se podía hacer antes con cualquier query, así que esta decisión no abre nada — pero ahora está documentado como el camino previsto, y por eso se dice aquí en vez de descubrirlo el día que pase.

**Que la ruta ignore la query es hoy una propiedad del código, no una garantía.** Por eso T-A-28, T-A-29 y T-A-26 la fijan como caso: el día que alguien añada un `searchParams` ahí, rompería una web que no es nuestra y no se enteraría nadie.

**Qué lo revertiría.** Que la ruta dejara de estar detrás de una CDN, o que apareciera una forma de purgar que no ate a un proveedor.

---

## ADR-1005 — Los ajustes salen por API, y `setup_completed` no (resuelve #282, aplica #284)

**Contexto.** La fase avisa de los cambios de ajustes con el evento `settings.updated`. Y la web de destino **no puede pedirlos**: `docs/DEVELOPER.md` lo dice tal cual —«los ajustes del sitio y el SEO por defecto siguen sin endpoint público»—.

Un aviso de algo que quien lo recibe no puede consultar es un aviso vacío: le dice «esto cambió» y le deja sin forma de saber qué. O se abre la ruta, o el evento no debería existir.

**Decisión.** `GET /api/settings`, pública y sin CORS, con el mismo criterio que `/api/content/:key`. Devuelve `site` y `seo` con sus valores **efectivos** —los que usa el layout, con los defectos aplicados y pasados por su esquema, tal como los da `readSettings` (ADR-404)—.

**Y devuelve esas dos claves, nunca `setup_completed`.** La tabla `settings` de `SPEC.md` §4 tiene tres, y esta ruta expone dos. No es por limpieza: ese ajuste dice si el bootstrap sigue abierto, y `/setup` responde 404 después de completarse **precisamente para no decirlo**. Sacarlo por una ruta pública anularía esa protección desde la ruta de al lado.

**La lista es explícita, no «todo lo que haya en la tabla».** Esa es la diferencia entre una ruta que se puede razonar y una que filtra la siguiente clave que alguien añada sin acordarse de esto.

**Consecuencias.**

- `docs/DEVELOPER.md` deja de ser cierto en esa línea y **se enmienda**.
- `SPEC.md` §5.3 no menciona esta ruta. **Se enmienda**, en vez de dejar que el código lo contradiga en silencio.
- Una ruta pública más que declarar en `tests/support/api-routes.ts`, con su motivo escrito. La guarda va a saltar hasta que se haga, y eso es lo que tiene que pasar.
- Escribir ajustes por HTTP **sigue sin existir**: `updateSettings` es una server action con su rol y su rate limit, y esto no la toca.

**Qué lo revertiría.** Que se retirara el evento `settings.updated`. Sin él, esta ruta no tiene quien la pida y sobra.

---

## ADR-1100 — El idioma por defecto se guarda como `''`, no con su código (resuelve #14)

**Contexto.** Para que `hero` exista una vez por idioma, `content_entries` y `revisions` ganan la columna `locale`, y el índice único pasa de `(key)` a `(key, locale)` (spec 17 §5.2). Queda decidir qué se guarda en ella para el idioma por defecto.

Lo natural es su código: `'es'`. Y tiene dos problemas que salen en cuanto se mira la migración.

**El primero: la migración tendría que adivinar.** Las filas que ya existen son del idioma por defecto, y una migración es SQL: no lee `cms.config.ts`. Para rellenar `locale = 'es'` tendría que suponer que el sitio está en español, o dejar las filas sin idioma hasta que un paso a mano las arreglara después de desplegar. Este producto se despliega con un botón (SPEC §11.1), y una migración que adivina es una migración que en algún despliegue se equivoca.

**El segundo: cambiar el idioma principal dejaría el contenido apuntando al de antes.** Quien pasa de `es` a `pt` —porque se equivocó, o porque el sitio cambia de mercado— tendría todo su contenido en una columna que dice `'es'`, que ya no es el idioma de `/`.

**Las salidas evaluadas.**

| Salida                                               | Por qué no                                                                                                            |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **El código, con la migración rellenando `'es'`**    | Acierta en este repositorio y se equivoca en cualquier despliegue que no sea en español                               |
| **El código, rellenado al arrancar desde la config** | Una escritura masiva en el arranque, en cada instancia serverless a la vez. Y el segundo problema sigue ahí           |
| **`NULL` para el de por defecto**                    | Un índice único de Postgres no considera iguales dos `NULL`: `hero` podría existir dos veces en el idioma por defecto |
| **`''` para el de por defecto**                      | Lo elegido                                                                                                            |

**Decisión.** `locale text not null default ''`. La cadena vacía es el idioma por defecto; cualquier otro valor es un código de `cms.config.ts`.

- Las filas de antes **ya son** del idioma por defecto: la migración es `ADD COLUMN ... DEFAULT ''` y no toca datos.
- Cambiar el código del idioma principal es cambiar una etiqueta: el contenido sigue siendo el de `/`.

**A cambio de qué.** De un valor especial, y los valores especiales se escriben a mano en una consulta y se olvidan en la siguiente. Por eso la traducción vive en **un solo sitio**, `cms/core/idiomas.ts`, con la constante `COLUMNA_DEL_IDIOMA_POR_DEFECTO`, y ninguna consulta escribe `''`.

Y de un caso raro que se acepta sabiendo que existe: si alguien declara `en` como segundo idioma, publica en él, y después lo convierte en el de por defecto, esas filas en `'en'` dejan de verse, porque el de por defecto se lee de `''`. Se arregla moviéndolas con una sentencia; lo que no se hace es intentar adivinarlo.

**Qué lo revertiría.** Que hiciera falta conocer el idioma de una fila sin `cms.config.ts` delante —un volcado leído por otra herramienta, por ejemplo—. Entonces habría que guardar el código y pagar la migración que adivina, con un paso explícito para el sitio que no esté en español.

---

## ADR-1101 — Cada idioma va por su lado: sin fallback y sin elementos compartidos (resuelve #14)

**Contexto.** Strapi, que es la referencia de lo que se pidió, ofrece dos cosas además de separar los idiomas: campos que no se traducen («este campo es igual en todos») y, en la lectura, caer al idioma por defecto cuando falta una traducción. Las dos son cómodas y las dos complican el modelo.

**Decisión.** En esta fase, ninguna de las dos.

- **Sin fallback en la lectura.** `getContent('hero', 'en')` devuelve lo publicado en inglés y, si no hay nada, los valores vacíos de ADR-404. Nunca el español. Un idioma a medio traducir se ve a medio traducir, en vez de mezclar dos idiomas en la misma página sin que nadie lo haya decidido; y en el panel las secciones que faltan salen como «Sin publicar todavía», que es la pista que hace falta.
- **Sin elementos compartidos en las listas.** Cada idioma tiene su lista, con sus elementos y su orden. Un testimonio en inglés no «es» ninguno de los españoles. Es lo que permite que la web en inglés tenga tres preguntas frecuentes y la española siete, que es lo normal cuando un mercado es más pequeño.
- **Sin campos compartidos.** Para no rehacer imágenes y enlaces al traducir está «Rellenar desde Español» en las secciones fijas: copia el borrador del idioma por defecto como un guardado, sin publicar.

**A cambio de qué.** De que cambiar la foto de la portada en los dos idiomas sean dos cambios, y de que una lista no se pueda copiar de un idioma a otro. Los dos están en `docs/PENDIENTES.md`, con su motivo.

**Por qué no hacerlo ya.** Un campo compartido significa que guardar en un idioma escribe en las filas de todos, y eso abre preguntas sin respuesta obvia: ¿qué pasa con el bloqueo optimista de la fila inglesa cuando se guarda la española? ¿Se marca `changed` un idioma que nadie ha tocado? ¿Se publica la foto en inglés cuando se publica en español? Cada una es una decisión de producto, y meterlas en la misma fase que la separación las habría escondido dentro de un PR enorme.

**Qué lo revertiría.** Que el uso real enseñe que la mayor parte de los cambios son de campos que no se traducen. Entonces los campos compartidos pasan a ser la fase siguiente, con su spec.

---

## ADR-1102 — El panel elige idioma por cookie, cada página fija el suyo, y «Publicar todo» no cruza idiomas (resuelve #14)

**Contexto.** Quien edita tiene que poder elegir en qué idioma trabaja, y lo que guarde tiene que ir **a ese** idioma. Hay dos sitios donde guardar la elección: la URL (`/admin/content/hero?idioma=en`) o una cookie.

**Decisión.** Una cookie, `unocms_idioma`, como la del tema (`cms/tema.ts`), con un selector en la cabecera que solo aparece si hay más de un idioma.

- **La URL obligaba a llevar el parámetro en cada enlace** del panel: las tarjetas del inicio, la lista, el historial, los «volver». El primero que se olvidara devolvería al editor al español sin avisar, y sería un fallo que solo se ve navegando.
- **Pero la cookie sola sería peligrosa**, y por eso van con ella dos reglas:
  1. **Cada página lee el idioma una vez, al componerse, y lo deja cerrado en sus server actions.** Si en otra pestaña se cambia el selector, lo que se guarda desde esta sigue yendo al idioma con el que se compuso. Leer la cookie dentro de la action desviaría la escritura de una pestaña con lo que se hizo en otra.
  2. **Cada pantalla de edición lleva una etiqueta con su idioma** («En English»), y el editor se monta con el idioma como `key` de React. Sin la `key`, al cambiar de idioma React reutilizaría el editor montado, y su estado —el texto del idioma anterior— acabaría en el autoguardado del nuevo.
- **Al cambiar de idioma desde un elemento de lista se vuelve a la lista**, porque ese elemento no existe en el otro idioma (ADR-1101). El destino se construye con el nombre de una colección declarada, nunca copiando la ruta que manda el navegador.

**«Publicar todo» publica solo el idioma que se está mirando.** El botón está en el inicio, que enseña las secciones de un idioma; publicar también lo pendiente en los demás sería publicar cosas que quien pulsa no tiene delante.

**A cambio de qué.** De que no se pueda mandar a alguien un enlace a «la portada en inglés»: se manda el enlace y se le dice que elija English. Y de que dos pestañas puedan enseñar idiomas distintos en el selector: lo que manda en cada una es su etiqueta.

**Qué lo revertiría.** Que hiciera falta enlazar a un idioma concreto (desde un correo, por ejemplo). Entonces se añade el parámetro como **entrada** que fija la cookie al llegar, no como estado que haya que arrastrar por todo el panel.

## ADR-1200 — La web externa se declara en `cms.config.ts`, y con ella la raíz lleva a `/setup` o a `/admin` (resuelve #314)

**Contexto.** La spec 14 decidió que la raíz lleva al panel cuando la web vive fuera, y que «vive fuera» es la misma condición que apunta el iframe de la vista previa: `PREVIEW_URL` y su origen en `PREVIEW_ORIGINS`. En el primer despliegue de verdad (Boka Verde) la raíz servía la landing de ejemplo con el contenido real, porque esas variables son las de una funcionalidad **opcional** y la guía de instalación lo dice así. La raíz dependía de algo que nadie tenía por qué haber puesto.

**Decisión.** Dos cambios, en la spec 18:

1. **`defineConfig` acepta `webExterna: boolean`**, por defecto `false`. La raíz y el sitemap usan `webExterna()` = `appConfig.webExterna || laWebViveFuera()`. Va en el código porque es un hecho del proyecto —quien escribe `cms.config.ts` sabe si su web vive fuera— y porque no es un permiso: quién puede leer borradores sigue en `PREVIEW_ORIGINS`, en el entorno, por lo que dice la spec 08.
2. **Con el sitio sin configurar y la web fuera, la raíz redirige a `/setup`** (307). El motivo de la spec 14 §3 para no redirigir era no dejar a nadie sin camino a `/setup`; redirigiendo **a** `/setup` se cumple. Con la web en casa, la pantalla de «todavía no está listo» se queda como estaba.

**A cambio de qué.** De la garantía de T-248-5: que la raíz y el iframe no puedan discrepar. Con `webExterna: true` y sin vista previa remota, la raíz lleva al panel y el iframe enseña la landing de ejemplo. Se acepta porque el estado contrario publica el contenido en un dominio que nadie eligió, y el iframe apuntando a casa ya era lo que hacía cualquier despliegue sin vista previa remota. Se conserva la condición antigua en el «o» para que ningún despliegue que hoy redirige deje de hacerlo al actualizar.

**Qué lo revertiría.** Que la vista previa remota dejara de ser opcional para una web de fuera. Entonces la condición única vuelve a valer, y `webExterna` sobra.

**Enmienda.** La spec 14 §2 y §3, y sus casos T-248-4 y T-248-5, quedan sustituidos por la spec 18 §2 y §3. Está anotado al principio de la spec 14.

## ADR-1300 — Eliminar elementos de una colección es de administración (resuelve #319)

**Contexto.** SPEC §5.3 daba `deleteItem` al rol `editor`. La pantalla de colecciones, en cambio, le escondía el botón al editor con un comentario que decía «eliminar es de administración, igual que en la biblioteca de imágenes», y un test de interfaz lo vigilaba. El servidor hacía lo que decía la SPEC: cualquier editor podía llamar a la action a mano y borrar un elemento publicado con todas sus revisiones. Era una contradicción resuelta en silencio, y en el sitio equivocado: la defensa vivía en la capa que el atacante controla.

**Decisión.** `deleteItem` exige `admin` en el servidor. La decidió el dueño del producto en la auditoría de la spec 19.

**A cambio de qué.** Un editor que crea un elemento por error no puede quitarlo: tiene que pedírselo a quien administra. Es el mismo trato que borrar una imagen, y por el mismo motivo: borrar quita contenido que puede estar publicado y no tiene deshacer, mientras que dejarlo sin publicar no rompe nada.

**Qué lo revertiría.** Una papelera: un borrado que se pueda deshacer deja de ser una operación de administración.

**Enmienda.** SPEC §5.3, fila de `deleteItem`.

## ADR-1301 — El intento de contraseña se reserva antes de verificarlo (resuelve #319)

**Contexto.** El bloqueo de cuenta (ADR-303 lo llama «la defensa que de verdad sostiene el caso») se calculaba así: leer la fila, verificar con Argon2 —decenas de milisegundos—, y escribir el contador calculado a partir de lo leído. Con intentos en paralelo, todos leían el mismo valor antes de que nadie escribiera: una ráfaga de cien contraseñas costaba un fallo. Y una escritura vieja podía quitar un bloqueo que otra acababa de poner. Ningún test lanzaba intentos concurrentes.

**Decisión.** Cada intento **reserva** su fallo antes de verificar, con un solo `UPDATE … SET failed_logins = failed_logins + 1, locked_until = CASE … END WHERE id = $1 AND (locked_until IS NULL OR locked_until <= $now) RETURNING …`. Postgres serializa las escrituras sobre una fila y vuelve a evaluar el `WHERE` con la fila ya cambiada, así que el intento que llega al umbral pone el bloqueo y los siguientes no consiguen fila: no verifican. Un acierto pone el contador a cero. `changePassword` usa la misma reserva: tantear la contraseña actual desde esa pantalla bloquea la cuenta igual que hacerlo en el acceso.

`nextFailureState` se queda como **referencia**: un test comprueba, intento a intento, que la sentencia deja la fila igual que dice la función.

**A cambio de qué.** Un acierto escribe siempre en la base, también cuando no había fallos. Y quien tiene una sesión robada puede bloquear la cuenta desde «Cambiar contraseña»; ya podía hacer cosas peores con esa sesión, y el bloqueo es lo que le impide llevarse la cuenta.

**Qué lo revertiría.** Un limitador global (Upstash, ADR-303) no lo sustituye: limita por IP, y esto protege la cuenta.

## ADR-1302 — La IP es la que añade el proxy de delante, no la que escribe el cliente (resuelve #319)

**Contexto.** Tres sitios —el acceso, `/setup` y las invitaciones— cogían la **primera** entrada de `X-Forwarded-For`, con un comentario que decía que las siguientes las podía escribir el cliente. Es al revés: cada proxy añade al final, así que la primera es la que traía la petición. Con una cabecera inventada en cada intento, el límite por IP no limitaba, y la auditoría guardaba la IP que quisiera el atacante.

**Decisión.** Una sola función, `ipDelCliente`, y un test que impide leer la cabecera en ningún otro sitio:

- En Vercel (`VERCEL=1`), `x-real-ip`, que escribe la plataforma.
- Fuera, la **última** entrada de `X-Forwarded-For`: la que añadió el proxy que tenemos delante.
- Sin ninguna, `desconocida`.

**A cambio de qué.** Detrás de **dos** proxys (una CDN y un nginx, por ejemplo), la última entrada es la de la CDN y todos los visitantes comparten límite. Falla del lado seguro —limita de más, no de menos— y se arregla con una variable de saltos de confianza si alguien lo necesita. Y con `next start` expuesto directamente no hay forma fiable: Next no deja leer la dirección del socket. Está dicho en `.env.example`.

**Qué lo revertiría.** Que Next expusiera la dirección de la conexión a las rutas.

## ADR-1400 — Verificación en dos pasos obligatoria, con códigos de recuperación y sin «un admin te la quita» (resuelve #10)

**Contexto.** La auditoría de la spec 19 cerró agujeros, pero la contraseña seguía siendo el único factor: una contraseña filtrada en otro sitio y reutilizada aquí bastaba para entrar en el panel, y desde el panel se publica en la web de alguien. SPEC §10.1 dejaba la 2FA para después, con la columna ya reservada.

**Decisión.** Las tres respuestas las dio el dueño del producto:

1. **Obligatoria para todas las cuentas**, sin distinguir rol. Quien entra sin ella llega a una sesión `mfa: 'alta'` que solo abre `/admin/verificacion`. La frenan tres capas —middleware, layout de `(panel)` y pipeline de actions— porque Next no vuelve a ejecutar un layout en las navegaciones de cliente (#234).
2. **Diez códigos de recuperación** de un solo uso, que se enseñan una vez y se guardan como SHA-256.
3. **Sin «un admin te la quita»** desde el panel. Una cuenta de admin robada podría quitársela a cualquiera. La salida es `pnpm mfa:quitar <correo>`, que exige la base de datos.

El código va **en el mismo envío** que la contraseña, no en un paso aparte: un segundo paso confirmaría que la contraseña era buena. Un código mal cuenta en el bloqueo igual que una contraseña mal (ADR-1301). El mismo código no vale dos veces: se guarda el último paso aceptado, en una sentencia condicionada. El secreto va cifrado con AES-256-GCM y una clave derivada de `APP_SECRET` por HKDF, como pedía ADR-004.

**A cambio de qué.**

- Cambiar `APP_SECRET` deja inservibles todos los secretos de 2FA. El código no lo trata como «no hay 2FA», que dejaría entrar con la contraseña sola: lo trata como fallo. Rotar `APP_SECRET` exige pasar `pnpm mfa:quitar` a cada cuenta, y está dicho en `.env.example`.
- Si el único admin pierde el móvil y los códigos, solo puede volver a entrar quien tenga la base de datos.
- Se añade una dependencia, `uqr`, para el QR. No tiene dependencias propias.

**Qué lo revertiría.** Llaves físicas (WebAuthn). Con ellas, TOTP pasaría a ser la segunda opción y no la única.

## ADR-1600 — Zod pasa a la 4, y la traducción de sus errores recibe el valor validado (resuelve #353)

**Contexto.** SPEC §2 fijaba «Zod v3». GHSA-mrhx-c7xc-m3w5 (alto: agotar la memoria validando colecciones con tope) afecta a toda la serie 3 y solo se corrige en la 4.6.6, y §11 exige `pnpm audit` sin avisos altos. No es un aviso lejano: `reorderItems` valida una lista con tope y es una action que se puede llamar a mano.

La 4 cambia los nombres de los códigos de error, y los mensajes que lee quien edita salen de traducir esos códigos. Una traducción vieja no falla: cae en el respaldo genérico.

**Decisión.**

1. `zod` 4, y SPEC §2 enmendada.
2. `fieldsFromZod(error, recibido)` pide **el valor que se validó**, y es obligatorio. Zod 4 ya no dice en el error si el campo faltaba o traía otro tipo, y son dos frases distintas. La alternativa, `reportInput`, mete lo recibido en cada error, y `cms/core/content.ts` escribe esos errores en el registro.
3. Los valores por defecto usan `prefault` y no `default`. En la 4, `default` devuelve el valor sin validarlo y compartiendo sus objetos internos con la configuración; `prefault` hace lo que hacía `default` en la 3.
4. Los mensajes, uno por tipo de fallo, están fijados en `tests/unit/mensajes-de-campo.test.ts`. Se escribió y pasó con la 3 antes de subir.

**A cambio de qué.** `fieldsFromZod` se exporta, así que un fork que la llame en sus propias actions tiene que pasarle el segundo argumento; se lo dice el compilador. Y la 4 es más estricta en tres sitios: un identificador tiene que ser un UUID bien formado (los nuestros los genera Postgres y lo son), `Infinity` deja de ser un número válido y un entero no puede pasar de 2^53 − 1.

**Qué lo revertiría.** Nada previsible: la serie 3 no tiene versión corregida.

## ADR-1500 — La vista previa sigue lo que se edita, y la web dice dónde sale cada cosa (resuelve #351)

**Contexto.** SPEC §6.1 paso 5 pide desplazarse a la sección editada. Solo lo hacía la landing de este repositorio, una vez y al cargar; el cliente de una web de fuera (ADR-701) no lo hacía. Y nada contemplaba que un mismo dato saliera en varios sitios de la página.

**Decisión.** La web marca los sitios con `data-cms-key`, que ahora se puede repetir y admite varias claves. El iframe los busca, va al primero, se mantiene ahí al escribir, y se los cuenta al panel (`cms:places`), que ofrece un selector cuando hay más de uno (`cms:go-to`). `cms:places` sustituye a `cms:section-visible`, que se mandaba y nadie escuchaba.

Los sitios se descubren **en la página**, no se declaran en `cms.config.ts`: una lista aparte se desincronizaría en cuanto alguien moviera una sección, y ninguna de las dos partes lo notaría.

**A cambio de qué.**

- El cliente remoto deja de limitarse a entregar contenido: mueve el desplazamiento de una web que no es nuestra. Solo al abrir, al escribir sin nada a la vista, al cambiar de tamaño o cuando se pide desde el panel.
- La lógica está escrita dos veces, porque el cliente remoto es una cadena que no puede importar nada. Los mismos casos corren contra las dos.
- Si algo solo sale en otra página de la web, no se puede enseñar. Está en `PENDIENTES.md`.

**Qué lo revertiría.** Que el cliente remoto pasara a construirse con un empaquetador: entonces la lógica se escribiría una vez.

**Enmienda.** SPEC §6.1 paso 5, spec 05 §3.4 y spec 08 §4.6.

## ADR-1700 — Las copias traen lo nuevo ellas solas, y lo que pasa la CI se despliega sin visto bueno (resuelve #350)

**Contexto.** Cada cliente despliega su copia de este repositorio. Llevarles un arreglo era mezclar a mano en cada una, y la que nadie miraba se quedaba atrás: al medirlo había una veintiún cambios por detrás, con arreglos de seguridad entre ellos.

**Decisión.** El dueño del producto decidió que **lo que pase todas las pruebas se despliegue solo**. Cada copia mira una vez al día, mezcla en una rama, lanza su propia CI y, si sale en verde, `main` avanza a ese mismo commit (spec 22).

1. **Tira la copia, no empuja uno-cms.** Este repositorio es público: empujar exigiría tener aquí la lista de clientes y una credencial que escribe en todos.
2. **Clave de despliegue, no `GITHUB_TOKEN` ni un token personal.** Lo que empuja `GITHUB_TOKEN` no lanza la CI y no puede tocar workflows. Un token personal vale para todos los repositorios y caduca. La clave vale para uno y no caduca.
3. **Un choque en la landing, el modelo o los tests lo gana la copia, con el fichero entero.** En el resto —`cms/` sobre todo— se para y avisa. Quedarse ahí con lo de la copia perdería en silencio el arreglo que se venía a traer.
4. **El panel avisa por el tiempo que lleva algo sin entrar, no por el motivo.** Así cubre también que GitHub no arranque los jobs, que pasó en octubre de 2026 por un problema de pago y no dejó rastro en ningún sitio que se mirara.

**A cambio de qué.**

- **Un fallo que la CI no vea llega a todas las copias en un día.** La CI es ahora lo único que hay entre `main` de uno-cms y las webs de los clientes, y quien pueda escribir en ese `main` puede escribir en ellas.
- Un arreglo en un fichero de la landing que choque **no llega**. Queda dicho en el commit de la mezcla y en ningún sitio más.
- Las migraciones solo pueden añadir; quitar algo cuesta dos entregas.
- Un aviso de seguridad nuevo en una dependencia pone la CI en rojo y para también las actualizaciones, hasta que uno-cms lo arregle.
- En repositorios privados gasta minutos de Actions: uno al día, y dos CI enteras por cada actualización que entra.

**Qué lo revertiría.** Publicar `cms/` como paquete (SPEC §10.8): entonces actualizar sería subir una versión, y sobraría toda la mezcla.

## ADR-1800 — La fuente del panel va en el repositorio, no se descarga al construir (resuelve #354)

**Contexto.** `next/font/google` pide la fuente a Google en cada construcción. Una respuesta rara tumbó un job de CI y un despliegue de Vercel. En una copia que se actualiza sola, ese despliegue no lo reintenta nadie.

**Decisión.** `next/font/local` con los dos woff2 que servía Google, versionados en `app/fuentes/` junto a su licencia (OFL 1.1). Son 68 KB en total. La familia, los pesos, los dos juegos de caracteres y la CSP no cambian. `tests/unit/la-fuente-va-en-el-repositorio.test.ts` impide volver atrás.

La alternativa era reintentar el build cuando fallara. Se descarta: habría que hacerlo en CI y en el Vercel de cada copia, y deja la dependencia donde estaba.

**A cambio de qué.** Las mejoras de la fuente ya no llegan solas: hay que cambiar los ficheros a mano, y `app/fuentes/README.md` dice cómo. Y los `unicode-range`, que antes traía la hoja de Google, ahora están escritos en `app/fuente.ts`: si se cambia un fichero, hay que cambiar el suyo.

**Qué lo revertiría.** Nada previsible.
