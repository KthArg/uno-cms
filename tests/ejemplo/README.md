El modelo y las secciones con los que se prueba el CMS (spec 23).

`vitest.config.ts` y `tsconfig.pruebas.json` resuelven `@/cms.config` aquí, así que los tests del
producto no dependen de lo que tenga la web de cada copia. **Una copia no toca este directorio.**

Un test propio de una copia, que necesite **su** modelo, lo pide al principio del fichero:

```ts
vi.mock('@/cms.config', () => import('../../cms.config'));
```

En uno-cms son iguales que los de fábrica, y lo vigila `tests/unit/modelo-de-ejemplo.test.ts`.
