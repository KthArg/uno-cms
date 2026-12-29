Núcleo agnóstico del proyecto (SPEC §3, §5.1). Todo módulo aquí importa `server-only`, salvo
`types.ts`, que solo declara tipos y no emite ni una línea de JavaScript.

`config.ts` y `schema-gen.ts` convierten `cms.config.ts` en esquemas laxos y estrictos; de ahí
salen solos los formularios del panel, la validación y los tipos que consume la landing.

`content.ts` separa **la lectura de verdad** de la cacheada (ADR-405): `readContent` es la que se
prueba, `getContent` la que sirve la landing con su tag de invalidación. La misma separación se
repite en `settings.ts` y en `preview-content.ts`, y por el mismo motivo — `unstable_cache` lanza
fuera de una petición de Next, y un módulo que solo se puede ejecutar dentro de un servidor acaba
sin tests.

`idiomas.ts` es el único sitio que traduce entre el **código** de un idioma (`es`, `en`) y lo que
guarda la columna `locale`, donde el de por defecto es la cadena vacía (ADR-1100). Ninguna consulta
escribe esa cadena a mano. `idioma-del-panel.ts` lee y valida la cookie con la que el panel recuerda
en qué idioma se trabaja (ADR-1102).

`web-externa.ts` decide si la landing vive fuera de este despliegue: lo que declara `cms.config.ts`
con `webExterna`, o la vista previa remota puesta (spec 18, ADR-1200). Con eso decide la raíz si
lleva al panel y el sitemap si anuncia algo.

`version.ts` compara la versión de uno-cms que lleva una copia con la última publicada (spec 22,
ADR-1700). Sin versión apuntada en `cms/version-instalada.json` no pregunta nada a nadie.
