# 23 — Los tests del producto no dependen de la web de cada copia

> Issue #356. Sale de la spec 22: una copia que se actualiza sola pasa su CI con los tests de
> uno-cms, y esos tests daban por hecho el modelo de ejemplo.

## 1. El problema

`cms.config.ts` y `components/site/` son lo primero que cambia una copia. Los tests de `unit`, `ui` e
`integration` leían de ahí `hero`, `testimonials` y `faqs`: cualquier test nuevo podía poner en rojo
una copia en la que no hay nada roto, y parar su actualización.

## 2. Qué se decide

- **`tests/ejemplo/` guarda un modelo y unas secciones que son de los tests**, y Vitest y el
  `typecheck` de los tests resuelven `@/cms.config` ahí. Una copia no lo toca.
- El `tsconfig.json` de siempre deja fuera esas tres suites, y `tsconfig.pruebas.json` las comprueba
  con ese modelo. `pnpm typecheck` hace las dos.
- **Los e2e no pueden usar otro modelo**: van contra la web que se despliega. Los que dependen del
  de ejemplo están en la lista `DEL_EJEMPLO`, y una copia los quita con `testIgnore` de una vez.

Dos copias ya lo hacían así por su cuenta; se trae su forma, para que la suya sobre.

**A cambio de qué.** El modelo de ejemplo está dos veces. Si se separan, los tests dejarían de probar
el que viene de fábrica, así que en la CI de uno-cms —y solo ahí— se comprueba que son iguales.

## 3. Casos

| Caso    | Qué comprueba                                                                                 |
| ------- | --------------------------------------------------------------------------------------------- |
| T-356-1 | Con un `cms.config.ts` sin ninguna clave del de ejemplo, pasan las tres suites y el typecheck |
| T-356-2 | En uno-cms, los ficheros de `tests/ejemplo/` son los de fábrica                               |
| T-356-3 | En uno-cms, un e2e que nombra algo del modelo de ejemplo está en `DEL_EJEMPLO`                |
| T-356-4 | En uno-cms, ningún test de esas suites importa `components/site`                              |

T-356-3 y T-356-4 se exigían también en las copias, y ponían en rojo a la que probara su propia web:
salió al actualizar dos de verdad.

T-356-1 no es un test: es cambiar el modelo y ejecutar. Se hizo y está contado en `PROGRESS.md`.
