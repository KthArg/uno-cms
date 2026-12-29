import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FUENTE_DEL_CLIENTE_REMOTO } from '@/cms/preview/cliente-remoto';
import { PreviewProvider } from '@/cms/preview/PreviewProvider';

/**
 * T-351-1 … T-351-13: **la vista previa enseña lo que se está editando** (spec 21 §5.1).
 *
 * ## Los mismos casos contra las dos implementaciones
 *
 * La landing de este repositorio usa `PreviewProvider`; una web de fuera, el cliente que se sirve
 * como cadena de texto y no puede importar nada. La lógica está escrita dos veces, y lo que impide
 * que se separen es este fichero: cada caso corre contra las dos.
 *
 * ## La maqueta es de mentira, y es la mínima
 *
 * jsdom no maqueta: todas las cajas miden cero. Aquí cada nodo dice dónde está con `data-y` y
 * `data-alto`, y la ventana mide 800. Que un navegador de verdad acabe enseñando la sección lo
 * comprueba T-351-19.
 */

const CMS = 'https://mi-cms.example';
const ALTO_DE_VENTANA = 800;

interface Objetivo {
  readonly key: string;
  readonly coleccion?: string;
  readonly indice?: number;
}

interface Entorno {
  readonly origen: string;
  readonly montar: (objetivo: Objetivo) => Promise<() => void>;
}

let crearCliente: (origen: string) => (alCambiar: () => void) => () => unknown;

beforeAll(async () => {
  const url = `data:text/javascript;base64,${Buffer.from(FUENTE_DEL_CLIENTE_REMOTO, 'utf8').toString('base64')}`;
  crearCliente = (
    (await import(/* @vite-ignore */ url)) as {
      crearCliente: typeof crearCliente;
    }
  ).crearCliente;
});

const ENTORNOS: readonly (readonly [string, Entorno])[] = [
  [
    'PreviewProvider',
    {
      origen: window.location.origin,
      montar: async (objetivo) => {
        const { unmount } = render(
          <PreviewProvider initial={{}} objetivo={objetivo}>
            {null}
          </PreviewProvider>
        );
        return Promise.resolve(unmount);
      },
    },
  ],
  [
    'cliente remoto',
    {
      origen: CMS,
      montar: async (objetivo) => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
          ok: true,
          json: () => Promise.resolve({ contenido: {}, objetivo }),
        } as Response);
        const desconectar = crearCliente(CMS)(() => undefined);
        await vi.advanceTimersByTimeAsync(0);
        return () => {
          desconectar();
        };
      },
    },
  ],
];

let desplazado = 0;

function pagina(html: string): void {
  const raiz = document.createElement('div');
  raiz.id = 'web';
  raiz.innerHTML = html;
  document.body.append(raiz);
}

function desplazarA(y: number): void {
  desplazado = y;
  document.dispatchEvent(new Event('scroll'));
}

/** Deja pasar el repaso: los cambios del DOM se agrupan y se miran una vez. */
async function repasar(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
}

function mensaje(data: unknown, origin: string): void {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, origin }));
  });
}

/** Lo que se ve en la ventana, según la maqueta de mentira. */
function aLaVista(selector: string): boolean {
  const nodo = document.querySelector(selector);
  const caja = nodo?.getBoundingClientRect();
  return caja !== undefined && caja.bottom > 0 && caja.top < ALTO_DE_VENTANA;
}

const TRES = `
  <section id="hero" data-cms-key="hero" data-y="0" data-alto="800"><h1>Bienvenida</h1></section>
  <section id="about" data-cms-key="about" data-y="2000" data-alto="400"><h2>La historia</h2></section>
  <section id="faqs" data-cms-key="faqs" data-y="4000" data-alto="1200"><h2>Preguntas</h2></section>`;

const REPETIDA = `
  <header id="arriba" data-cms-key="hero" data-cms-name="Portada" data-y="0" data-alto="800"></header>
  <section id="medio" data-cms-key="hero" data-y="2000" data-alto="400"><h2>Otra vez</h2></section>
  <footer id="abajo" data-cms-key="hero" data-y="5000" data-alto="200"></footer>`;

describe.each(ENTORNOS)('%s', (_nombre, { origen, montar }) => {
  let avisos: { nombres: string[]; actual: number }[] = [];
  let desmontar: (() => void) | null = null;

  const abrir = async (html: string, objetivo: Objetivo): Promise<void> => {
    pagina(html);
    desmontar = await montar(objetivo);
    await repasar();
  };

  const escribir = (key: string, seq = 1): void => {
    mensaje({ type: 'cms:update', key, data: { x: seq }, seq }, origen);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState({}, '', '/?unocms_preview=1&token=el-token');
    desplazado = 0;
    avisos = [];

    vi.stubGlobal('innerHeight', ALTO_DE_VENTANA);
    vi.stubGlobal('scrollBy', ({ top }: { top: number }) => {
      desplazarA(Math.max(0, desplazado + top));
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      const y = Number(this.getAttribute('data-y') ?? 0) - desplazado;
      return new DOMRect(0, y, 100, Number(this.getAttribute('data-alto') ?? 0));
    });
    vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
      return (this.hasAttribute('data-oculto') ? [] : [{}]) as unknown as DOMRectList;
    });
    vi.spyOn(window.parent, 'postMessage').mockImplementation(((
      dato: unknown,
      destino: unknown
    ) => {
      // Un aviso a otro sitio que no sea el panel no cuenta, y así cada caso vigila el origen.
      if (destino !== origen) return;
      const aviso = dato as { type: string; nombres: string[]; actual: number };
      if (aviso.type === 'cms:places') {
        avisos.push({ nombres: aviso.nombres, actual: aviso.actual });
      }
    }) as typeof window.postMessage);
  });

  afterEach(() => {
    desmontar?.();
    desmontar = null;
    cleanup();
    document.getElementById('web')?.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('T-351-1: al cargar se va a la sección que se edita, y no a otra', async () => {
    await abrir(TRES, { key: 'about' });

    expect(aLaVista('#about')).toBe(true);
    expect(aLaVista('#hero')).toBe(false);
    expect(aLaVista('#faqs')).toBe(false);
    // Cabe entera, así que se centra: (800 - 400) / 2 por encima.
    expect(desplazado).toBe(1800);
  });

  it('T-351-1: lo que no cabe en la ventana se enseña desde donde empieza', async () => {
    await abrir(TRES, { key: 'faqs' });

    expect(desplazado).toBe(4000);
  });

  it('T-351-2: si la sección aparece más tarde, se va a ella entonces', async () => {
    await abrir('<p>cargando</p>', { key: 'about' });
    expect(desplazado).toBe(0);
    expect(avisos.at(-1)).toEqual({ nombres: [], actual: 0 });

    document.getElementById('web')!.innerHTML = TRES;
    await repasar();

    expect(aLaVista('#about')).toBe(true);
  });

  it('T-351-3: al escribir con la sección a la vista, no se mueve nada', async () => {
    await abrir(TRES, { key: 'about' });

    // Movida un poco a mano, pero todavía a la vista.
    desplazarA(1500);
    escribir('about');
    await repasar();

    expect(desplazado).toBe(1500);
  });

  it('T-351-4: al escribir sin tenerla a la vista, vuelve', async () => {
    await abrir(TRES, { key: 'about' });

    desplazarA(4000);
    await repasar();
    escribir('about');
    await repasar();

    expect(aLaVista('#about')).toBe(true);
  });

  it('T-351-4: al cambiar de tamaño de pantalla, también vuelve', async () => {
    await abrir(TRES, { key: 'about' });

    // En móvil la misma página es mucho más larga: la sección ya no está donde estaba.
    document.getElementById('about')!.setAttribute('data-y', '6000');
    window.dispatchEvent(new Event('resize'));
    await repasar();

    expect(aLaVista('#about')).toBe(true);
  });

  it('T-351-5: desplazarse a mano sin escribir no devuelve a ningún sitio', async () => {
    await abrir(TRES, { key: 'about' });

    desplazarA(4000);
    await repasar();

    expect(desplazado).toBe(4000);
  });

  it('T-351-6: si sale en varios sitios los anuncia todos, con su nombre', async () => {
    await abrir(REPETIDA, { key: 'hero' });

    // El que puso la web, el del encabezado, y vacío: «Parte 3» lo escribe el panel.
    expect(avisos.at(-1)).toEqual({ nombres: ['Portada', 'Otra vez', ''], actual: 0 });
  });

  it('T-351-7: va al que pide el panel, y escribir después no lo saca de ahí', async () => {
    await abrir(REPETIDA, { key: 'hero' });

    mensaje({ type: 'cms:go-to', indice: 2 }, origen);
    expect(aLaVista('#abajo')).toBe(true);
    expect(avisos.at(-1)?.actual).toBe(2);

    escribir('hero');
    await repasar();
    expect(aLaVista('#abajo')).toBe(true);

    // Y si se va a mano a donde no hay ninguno, vuelve al elegido y no al primero.
    desplazarA(3500);
    await repasar();
    escribir('hero', 2);
    await repasar();
    expect(aLaVista('#abajo')).toBe(true);
  });

  it('T-351-7: un índice que no existe se ignora', async () => {
    await abrir(REPETIDA, { key: 'hero' });
    const antes = avisos.length;

    for (const indice of [3, -1, 0.5, 'constructor']) {
      mensaje({ type: 'cms:go-to', indice }, origen);
    }

    expect(desplazado).toBe(0);
    expect(avisos).toHaveLength(antes);
  });

  it('T-351-8: un `cms:go-to` de otro origen se ignora', async () => {
    await abrir(REPETIDA, { key: 'hero' });

    mensaje({ type: 'cms:go-to', indice: 2 }, 'https://atacante.example');

    expect(desplazado).toBe(0);
  });

  it('T-351-9: lo que no se pinta y lo anidado en otro igual no cuentan', async () => {
    await abrir(
      `<div data-cms-key="hero" data-cms-name="Solo móvil" data-oculto data-y="0"></div>
       <section id="buena" data-cms-key="hero" data-cms-name="Buena" data-y="3000" data-alto="400">
         <div data-cms-key="hero" data-cms-name="Dentro" data-y="3100" data-alto="100"></div>
       </section>`,
      { key: 'hero' }
    );

    expect(avisos.at(-1)?.nombres).toEqual(['Buena']);
    expect(aLaVista('#buena')).toBe(true);
  });

  it('T-351-10: una marca con varias claves vale para cada una, y no para una parecida', async () => {
    await abrir(
      `<section data-cms-key="about-largo" data-cms-name="Parecida" data-y="0" data-alto="400"></section>
       <section data-cms-key="hero  about" data-cms-name="Las dos" data-y="3000" data-alto="400"></section>`,
      { key: 'about' }
    );

    expect(avisos.at(-1)?.nombres).toEqual(['Las dos']);
  });

  it('T-351-11: un elemento de lista lleva a su sitio dentro de ella', async () => {
    const lista = `<section id="faqs" data-cms-key="faqs" data-y="1000" data-alto="5000">
      <div data-cms-key="otra" data-y="1100" data-alto="10">
        <p id="ajeno" data-cms-item="2" data-y="1100" data-alto="10"></p>
      </div>
      <p data-cms-item="0" data-y="1200" data-alto="100"></p>
      <p id="editado" data-cms-item="2" data-y="4500" data-alto="100"></p>
    </section>`;
    await abrir(lista, { key: 'faqs.abc', coleccion: 'faqs', indice: 2 });

    expect(aLaVista('#editado')).toBe(true);
  });

  it('T-351-11: sin esa marca, o si ya no está en la lista, a la sección', async () => {
    await abrir(TRES, { key: 'faqs.abc' });

    expect(desplazado).toBe(4000);
  });

  it('T-351-12: al pasar a mano de un sitio a otro, anuncia el nuevo', async () => {
    await abrir(REPETIDA, { key: 'hero' });

    desplazarA(1900);
    await repasar();

    expect(avisos.at(-1)?.actual).toBe(1);
    expect(desplazado).toBe(1900);
  });

  it('T-351-13: al desconectar deja de seguir', async () => {
    await abrir('<p>cargando</p>', { key: 'about' });
    const antes = avisos.length;

    desmontar?.();
    desmontar = null;
    document.getElementById('web')!.innerHTML = TRES;
    window.dispatchEvent(new Event('resize'));
    await repasar();

    expect(desplazado).toBe(0);
    expect(avisos).toHaveLength(antes);
  });
});
