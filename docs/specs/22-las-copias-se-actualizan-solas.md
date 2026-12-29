# 22 — Las copias se actualizan solas

> Issue #350, ADR-1600. Cada cliente tiene su propia copia de este repositorio. Hasta aquí, llevarles
> un arreglo era mezclar a mano, una por una, y acordarse.

## 1. Qué se pide

1. Lo que entra en `main` de uno-cms llega a cada copia **sin que nadie lo empuje**, y se despliega.
2. Quien administra una copia ve en el panel si hay algo nuevo, y si no está entrando.

Decidido por el dueño del producto: **lo que pasa todas las pruebas se despliega sin visto bueno.**

## 2. Cómo funciona

Todo ocurre en el repositorio de la copia, con `.github/workflows/actualizar.yml`. uno-cms no sabe
qué copias existen: es público, y la lista de clientes no va aquí.

1. **Traer** (una vez al día, o a mano). `scripts/traer-lo-nuevo.mjs` mezcla `main` de uno-cms en un
   commit aparte y lo sube a la rama `actualizacion/uno-cms`.
2. **Probar.** Esa rama lanza la **CI entera de la copia**, con sus tests y su contenido.
3. **Instalar.** En verde, `main` avanza a **ese mismo commit**, el que se probó. Vercel despliega
   `main`, como siempre.

Si algo choca o sale en rojo, `main` no se toca y se abre (o se pone al día) **un** issue en la
copia. GitHub avisa por correo a quien la vigila.

## 3. Qué se hace con los choques

| Fichero                                                            | Si choca                                                           |
| ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| La landing, el modelo, sus semillas, sus tests y su README         | Se queda **entero** el de la copia, y se dice en el commit         |
| `package.json`                                                     | Se mezcla clave a clave. En una dependencia, gana la versión mayor |
| `pnpm-lock.yaml`                                                   | Se vuelve a generar                                                |
| Cualquier otro: `cms/`, `middleware.ts`, configuración, workflows… | **Se para** y se abre el issue                                     |

Entero y no por trozos: media página de cada lado compila a veces y no funciona casi nunca.

## 4. Lo que lo hace seguro

- **La clave de escritura solo la ve el paso que empuja.** Es una clave de despliegue de ese
  repositorio y de ninguno más. Los tests, que ejecutan dependencias, corren en otro workflow sin ella.
- **Se instala lo probado o nada.** Si `main` se movió mientras corría la CI, no se empuja: al día
  siguiente se repite con lo nuevo. Nunca se fuerza `main`.
- **Las migraciones solo añaden.** Se aplican al construir, antes de que el código nuevo sirva; si la
  construcción falla, el código viejo sigue en línea con la base nueva. Una guarda lo vigila.
- **Apagado por defecto.** Sin la variable `ACTUALIZACION_AUTOMATICA=si`, los jobs no arrancan.

## 5. El aviso en el panel

`cms/version-instalada.json` guarda de qué commit de uno-cms viene la copia. Aquí es `null` y nadie
lo edita a mano: lo escribe el script. El panel, solo para administración, lo compara con la lista
pública de commits de uno-cms, como mucho una vez por hora.

- `null`: la función no existe en este despliegue y no se pinta nada.
- Al día: solo se dice en Ajustes.
- Hay algo nuevo: se dice en el inicio y en Ajustes.
- **Lleva más de tres días sin entrar**: se avisa como fallo. No hace falta saber por qué, y por eso
  cubre lo que el issue no puede: que GitHub ni siquiera arranque los jobs, que ya pasó por un pago.
- No se pudo preguntar: se dice en Ajustes. **Nunca se afirma «al día» sin haberlo comprobado.**

## 6. Casos

| Caso     | Qué comprueba                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------- |
| T-350-1  | Sin choques: un commit de mezcla con las dos historias y la versión apuntada                   |
| T-350-2  | Choque en un fichero de la copia: queda el suyo entero, y el commit lo nombra                  |
| T-350-3  | La copia borró un fichero suyo que uno-cms cambió: sigue borrado                               |
| T-350-4  | Choque en `cms/`: no hay commit, el árbol queda limpio y se dice qué fichero es                |
| T-350-5  | Nada nuevo: no hace nada. Si la versión apuntada era otra, la corrige                          |
| T-350-6  | Lo mismo que ya se probó no se vuelve a probar, salvo que se pida                              |
| T-350-7  | Sin historia común se dice, en vez de mezclar dos árboles enteros                              |
| T-350-8  | `package.json`: cada lado conserva lo suyo; en una dependencia gana la mayor; lo demás se para |
| T-350-9  | El workflow: apagado por defecto, la clave en un solo paso por job, y nunca se fuerza `main`   |
| T-350-10 | Solo instala lo que probó la CI de este repositorio, sobre el commit exacto                    |
| T-350-11 | Una migración que quita o cambia algo no pasa sin su motivo escrito                            |
| T-350-12 | El estado de la versión: al día, pendiente, no encontrada, sin red, respuesta rara             |
| T-350-13 | Lo que se pinta en cada estado, y que a los tres días cambia a fallo                           |

## 7. Lo que queda fuera

- **Webs que viven fuera del CMS.** Se actualiza el panel, no la web que lo lee.
- **Copias sin historia común** (las del botón «Deploy» de Vercel). Necesitan una primera mezcla a mano.
- **Enterarse al instante.** Se mira una vez al día: en un repositorio privado cada mirada gasta un
  minuto de GitHub Actions. Con prisa, se lanza a mano.
