El modelo y las secciones con los que se prueba el CMS (spec 23).

`vitest.config.ts` y `tsconfig.pruebas.json` resuelven `@/cms.config` aquí, así que los tests del
producto no dependen de lo que tenga la web de cada copia. **Una copia no toca este directorio.** Lo
suyo lo prueba importando su fichero por ruta relativa: `../../cms.config`.

En uno-cms son iguales que los de fábrica, y lo vigila `tests/unit/modelo-de-ejemplo.test.ts`.
