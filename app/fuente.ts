import localFont from 'next/font/local';

/**
 * La letra del panel (spec 11 §6, ADR-803).
 *
 * ## Por qué una sola familia
 *
 * La spec 10 pedía un serif para los titulares contra el sans del sistema. **Nunca llegó a
 * existir**: la ficha `--font-serif` apuntaba a una variable que no definía nadie y ningún
 * componente usaba `font-serif`, así que lo que se veía en pantalla era el `Georgia` del final
 * de la lista de reserva. Está contado en ADR-803.
 *
 * Y no se recupera. El serif editorial era coherente con «papel y tinta»; el vidrio pide letra
 * de interfaz —asta uniforme, altura de equis generosa, legible a doce píxeles sobre un fondo
 * translúcido—. La jerarquía la lleva el **peso**, que es una variable y no una segunda descarga.
 *
 * ## Por qué se autoaloja, y no es una preferencia
 *
 * Una hoja de estilos de un CDN no cargaría siquiera: la CSP de este proyecto no declara
 * `font-src`, así que hereda `default-src 'self'`. Autoalojar es además una petición menos a un
 * tercero desde el panel de alguien.
 *
 * ## Por qué los ficheros están en el repositorio (ADR-1800, issue #354)
 *
 * `next/font/google` también autoaloja, pero descarga los ficheros **en cada construcción**, y
 * una respuesta rara de Google tumbó un job de CI y un despliegue de Vercel. En `app/fuentes/`
 * están los mismos ficheros que servía, con su licencia.
 *
 * ## Dónde se aplica, y por qué no en el `<html>`
 *
 * En el contenedor del panel, con `className`. En la raíz teñiría también la landing pública,
 * que **está fuera de alcance** y tiene su propio presupuesto de 60 KB: cambiarle la letra desde
 * aquí sería colar un cambio de la landing dentro de una pieza que dice no tocarla.
 *
 * Por lo mismo no se toca la ficha `--font-sans` de Tailwind: `font-sans` se aplica desde la
 * raíz por el preflight, así que redefinirla llegaría a la landing por la puerta de atrás.
 */
export const fuenteDelPanel = localFont({
  src: './fuentes/schibsted-grotesk-latin.woff2',
  // Un rango y no cuatro entradas: el fichero es la fuente variable y los cuatro pesos que usa
  // el panel (400, 500, 600 y 700) salen de él. Llega a 900, y se corta en lo que se usa.
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  // La reserva se ajusta métricamente para que el cambio de fuente no mueva la maqueta.
  adjustFontFallback: 'Arial',
  declarations: [
    { prop: 'font-family', value: 'Schibsted Grotesk' },
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

/**
 * El latino ampliado (Ł, ő, ž…), que el navegador **solo descarga si hay un carácter suyo a la
 * vista**: de eso se encarga `unicode-range`, y por eso no se precarga.
 *
 * Declara la misma `font-family` que la de arriba, así que para el navegador es una sola familia
 * y no hay que poner esta constante en ningún `className`. Se exporta porque Next exige que cada
 * llamada a una fuente quede en una constante, y sin exportar sería una variable sin usar.
 */
export const fuenteDelPanelAmpliada = localFont({
  src: './fuentes/schibsted-grotesk-latin-ext.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  preload: false,
  // La reserva ya la pone la de arriba, y es la misma familia.
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'Schibsted Grotesk' },
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});
