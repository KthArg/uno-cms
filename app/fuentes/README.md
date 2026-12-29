# La fuente del panel

Los ficheros de Schibsted Grotesk que usa [`../fuente.ts`](../fuente.ts). Van en el repositorio para
que construir no dependa de Google (ADR-1800, #354).

| Fichero                             | Qué trae                                  | Cuándo se descarga                      |
| ----------------------------------- | ----------------------------------------- | --------------------------------------- |
| `schibsted-grotesk-latin.woff2`     | El latino básico: español, inglés…        | Siempre                                 |
| `schibsted-grotesk-latin-ext.woff2` | El latino ampliado: polaco, checo, turco… | Solo si hay un carácter suyo a la vista |

Los dos son la fuente **variable**: cada uno lleva todos los pesos, de 400 a 900.

## De dónde salen

Son los que servía Google Fonts, sin tocar (versión 1.100 de la fuente, la que dice el propio
fichero). El original está en
[schibsted/schibsted-grotesk](https://github.com/schibsted/schibsted-grotesk).

## La licencia

SIL Open Font License 1.1, en [`OFL.txt`](OFL.txt). Permite redistribuirlos con el proyecto **si ese
fichero los acompaña**, así que no se borra ni se separa de ellos. Cubre solo esta carpeta.

## Para cambiarlos

1. Pide `https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700` con un
   navegador actual: devuelve una hoja con la dirección de cada fichero y su `unicode-range`. Es la
   petición que hacía `next/font/google`, y a 29 de diciembre de 2026 da estos mismos dos ficheros,
   byte a byte.
2. Sustituye los dos ficheros y copia cada `unicode-range` a `app/fuente.ts`. Si no se corresponden,
   hay caracteres que salen con la letra de reserva y nada avisa.
