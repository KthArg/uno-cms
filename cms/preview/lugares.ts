// isomorphic-por-ubicación: `cms/preview/` es el único árbol de `cms/` que llega al cliente
// (ADR-106), así que no lleva `server-only` como el resto.

/**
 * Que la vista previa enseñe **lo que se está editando** (spec 21, ADR-1500).
 *
 * ## Está escrito dos veces, y hay un test que lo hace soportable
 *
 * Esto es lo que usa `PreviewProvider`. El cliente de una web de fuera lleva lo mismo dentro de
 * `cliente-remoto.ts`, porque aquello es una cadena de JavaScript suelta que no puede importar
 * nada. `tests/ui/lugares.test.tsx` corre **los mismos casos contra las dos**: si se cambia una y
 * no la otra, se pone rojo.
 */

/** La clave que se edita y, si es un elemento de lista, en qué lista y en qué posición. */
export interface ObjetivoEditado {
  readonly key: string;
  readonly coleccion?: string | undefined;
  readonly indice?: number | undefined;
}

export interface SeguidorDeLugares {
  /** Lo escrito ha cambiado: si no se ve ningún lugar, hay que volver. */
  readonly alEscribir: () => void;
  /** Lo que pide el selector del panel. */
  readonly irA: (indice: number) => void;
  readonly parar: () => void;
}

/** Un solo repaso por ráfaga: una web con animaciones cambia el DOM sin parar. */
const ESPERA_MS = 100;

/** Los sitios de la página donde sale lo que se edita, en el orden en que se leen. */
function buscarLugares({ key, coleccion }: ObjetivoEditado): HTMLElement[] {
  // Si el elemento ya no está en su lista no hay `coleccion`, pero la clave sigue diciendo cuál era.
  const clave = coleccion ?? key.split('.')[0] ?? key;
  const lugares: HTMLElement[] = [];

  for (const nodo of document.querySelectorAll<HTMLElement>('[data-cms-key]')) {
    if (!(nodo.getAttribute('data-cms-key') ?? '').split(/\s+/).includes(clave)) continue;
    // Lo que no se pinta no es un sitio al que ir: la versión de móvil de algo, en escritorio.
    if (nodo.getClientRects().length === 0) continue;
    // Vienen en orden de documento, así que el que lo contenga solo puede ser el último.
    if (lugares.at(-1)?.contains(nodo)) continue;

    lugares.push(nodo);
  }

  return lugares;
}

/** El elemento de la lista que se edita, si la web lo marca; si no, la sección entera. */
function destinoDentroDe(lugar: HTMLElement, { indice }: ObjetivoEditado): HTMLElement {
  if (indice === undefined) return lugar;

  for (const nodo of lugar.querySelectorAll<HTMLElement>(`[data-cms-item="${String(indice)}"]`)) {
    // De este lugar y no de otra lista metida dentro, que tendrá su propio elemento número dos.
    if (nodo.closest('[data-cms-key]') === lugar && nodo.getClientRects().length > 0) return nodo;
  }

  return lugar;
}

function nombreDe(lugar: HTMLElement): string {
  const nombre =
    lugar.getAttribute('data-cms-name') ??
    lugar.getAttribute('aria-label') ??
    lugar.querySelector('h1, h2, h3, h4, h5, h6')?.textContent ??
    '';

  return nombre.replace(/\s+/g, ' ').trim().slice(0, 40);
}

function seVe(nodo: HTMLElement): boolean {
  const caja = nodo.getBoundingClientRect();
  return caja.bottom > 0 && caja.top < window.innerHeight;
}

/** Cuánto falta: centrado si cabe, y si no, desde donde empieza. */
function distancia(nodo: HTMLElement, arriba: number, alto: number): number {
  const caja = nodo.getBoundingClientRect();
  if (caja.height < alto) return caja.top - arriba - (alto - caja.height) / 2;

  return caja.top - arriba - (parseFloat(getComputedStyle(nodo).scrollMarginTop) || 0);
}

/**
 * Se desplaza **solo dentro de esta ventana**.
 *
 * No es `scrollIntoView` a propósito: en un iframe del mismo origen, el navegador desplaza también
 * la página de fuera, y aquí eso es mover el formulario mientras alguien escribe en él.
 */
function llevarA(nodo: HTMLElement): void {
  let caja = nodo.parentElement;
  while (caja !== null && caja !== document.documentElement) {
    if (
      caja.scrollHeight > caja.clientHeight &&
      /auto|scroll/.test(getComputedStyle(caja).overflowY)
    ) {
      caja.scrollTop += distancia(nodo, caja.getBoundingClientRect().top, caja.clientHeight);
    }
    caja = caja.parentElement;
  }

  // `instant`: con el `scroll-behavior: smooth` de la web, abrir el editor sería ver la página
  // correr entera.
  window.scrollBy({ top: distancia(nodo, 0, window.innerHeight), behavior: 'instant' });
}

export function seguirLugares(
  objetivo: ObjetivoEditado,
  avisar: (nombres: string[], actual: number) => void
): SeguidorDeLugares {
  let actual = 0;
  let ubicado = false;
  let tocado = false;
  let volver = false;
  let ultimoAviso = '';
  let temporizador: ReturnType<typeof setTimeout> | null = null;

  const anunciar = (lugares: readonly HTMLElement[]): void => {
    const nombres = lugares.map(nombreDe);
    const aviso = JSON.stringify([nombres, actual]);
    if (aviso === ultimoAviso) return;

    ultimoAviso = aviso;
    avisar(nombres, actual);
  };

  const revisar = (): void => {
    temporizador = null;
    const hayQueVolver = volver;
    volver = false;

    const lugares = buscarLugares(objetivo);
    actual = Math.max(0, Math.min(actual, lugares.length - 1));
    const lugar = lugares[actual];

    if (lugar !== undefined) {
      const destino = destinoDentroDe(lugar, objetivo);
      const aLaVista = lugares.findIndex((otro) => seVe(destinoDentroDe(otro, objetivo)));

      if (!ubicado || (hayQueVolver && aLaVista === -1)) {
        ubicado = true;
        llevarA(destino);
      } else if (aLaVista !== -1 && !seVe(destino)) {
        actual = aLaVista;
      }
    }

    anunciar(lugares);
  };

  const programar = (conVuelta: boolean): void => {
    volver ||= conVuelta;
    temporizador ??= setTimeout(revisar, ESPERA_MS);
  };

  const alDesplazarse = (): void => {
    programar(false);
  };
  const alCambiarDeTamano = (): void => {
    programar(true);
  };
  const alTocar = (): void => {
    tocado = true;
  };
  const GESTOS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

  // La sección puede aparecer mucho después de cargar: la web se pinta cuando quiere.
  const cambios = new MutationObserver(() => {
    programar(false);
  });
  cambios.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-cms-key', 'data-cms-name', 'data-cms-item'],
  });

  // Y puede moverse de sitio mientras cargan las imágenes de más arriba. Solo hasta que quien
  // mira la toque: a partir de ahí, dónde está la página lo decide esa persona.
  const crecimiento =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          programar(!tocado);
        });
  crecimiento?.observe(document.body);

  // En captura, porque el `scroll` de una caja interior no burbujea.
  document.addEventListener('scroll', alDesplazarse, { capture: true, passive: true });
  window.addEventListener('resize', alCambiarDeTamano);
  for (const gesto of GESTOS) window.addEventListener(gesto, alTocar, { passive: true });

  programar(false);

  return {
    alEscribir: () => {
      programar(true);
    },
    irA: (indice) => {
      const lugares = buscarLugares(objetivo);
      const lugar = lugares[indice];
      if (lugar === undefined) return;

      actual = indice;
      ubicado = true;
      llevarA(destinoDentroDe(lugar, objetivo));
      anunciar(lugares);
    },
    parar: () => {
      if (temporizador !== null) clearTimeout(temporizador);
      cambios.disconnect();
      crecimiento?.disconnect();
      document.removeEventListener('scroll', alDesplazarse, { capture: true });
      window.removeEventListener('resize', alCambiarDeTamano);
      for (const gesto of GESTOS) window.removeEventListener(gesto, alTocar);
    },
  };
}
