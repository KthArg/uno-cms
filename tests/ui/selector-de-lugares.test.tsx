import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nombresDeLugares, PreviewFrame } from '@/cms/ui/PreviewFrame';

/**
 * T-351-14 … T-351-18: el selector de sitios, en el panel (spec 21 §5.2).
 */

const WEB = 'https://mi-web.example';
let enviados: { mensaje: unknown; origen: unknown }[] = [];

beforeEach(() => {
  enviados = [];
  vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockReturnValue({
    postMessage: (mensaje: unknown, origen: unknown) => {
      enviados.push({ mensaje, origen });
    },
  } as unknown as Window);

  render(
    <PreviewFrame src={`${WEB}/`} entryKey="hero" valores={{ title: 'x' }} origenDestino={WEB} />
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

function recibir(data: unknown, origin = WEB): void {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, origin }));
  });
}

function lugares(nombres: unknown, actual: unknown = 0) {
  return { type: 'cms:places', nombres, actual };
}

const selector = () => screen.queryByRole('group', { name: 'Dónde sale en tu página' });
const avisoDeNinguno = () => screen.queryByText(/No hay ningún sitio de la página marcado/);

describe('el selector de sitios', () => {
  it('T-351-14: con dos o más sale un botón por sitio, y el actual está pulsado', () => {
    recibir(lugares(['Portada', 'Pie de página'], 1));

    const botones = within(selector()!).getAllByRole('button');
    expect(botones.map((boton) => boton.textContent)).toEqual(['Portada', 'Pie de página']);
    expect(botones.map((boton) => boton.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  });

  it('T-351-14: con uno solo no hay nada que elegir', () => {
    recibir(lugares(['Portada']));

    expect(selector()).toBeNull();
    expect(avisoDeNinguno()).toBeNull();
  });

  it('T-351-15: pulsar pide ese sitio, al origen de la vista previa', () => {
    recibir(lugares(['Portada', 'Pie de página']));

    fireEvent.click(screen.getByRole('button', { name: 'Pie de página' }));

    expect(enviados.at(-1)).toEqual({ mensaje: { type: 'cms:go-to', indice: 1 }, origen: WEB });
  });

  it('T-351-16: sin nombre dice «Parte N», y dos iguales se distinguen', () => {
    expect(nombresDeLugares(['', 'Reservas', '  ', 'Reservas'])).toEqual([
      'Parte 1',
      'Reservas',
      'Parte 3',
      'Reservas (2)',
    ]);
  });

  it('T-351-16: tampoco se repiten si la web ya usa ese número', () => {
    expect(nombresDeLugares(['A', 'A (2)', 'A'])).toEqual(['A', 'A (2)', 'A (3)']);
  });

  it('T-351-16: si hay más sitios que botones, la cuenta es la de verdad', () => {
    recibir(lugares(Array.from({ length: 20 }, () => 'x')));

    expect(within(selector()!).getAllByRole('button')).toHaveLength(12);
    expect(screen.getByText(/Sale en 20 sitios/)).toBeInTheDocument();
  });

  it('T-351-16: los nombres los escribe la web: se recortan, y hay un tope', () => {
    const nombres = nombresDeLugares(Array.from({ length: 500 }, () => 'x'.repeat(5000)));

    expect(nombres).toHaveLength(12);
    expect(nombres[0]).toHaveLength(40);
  });

  it.each([
    ['de otro origen', lugares(['A', 'B']), 'https://atacante.example'],
    ['con nombres que no son texto', lugares(['A', { b: 1 }]), WEB],
    ['sin lista', lugares('AB'), WEB],
    ['sin actual', lugares(['A', 'B'], null), WEB],
  ])('T-351-17: un aviso %s se ignora', (_caso, data, origin) => {
    recibir(data, origin);

    expect(selector()).toBeNull();
  });

  it('T-351-18: si no sale en ninguno lo dice, y antes de saberlo no dice nada', () => {
    expect(avisoDeNinguno()).toBeNull();

    recibir(lugares([]));
    expect(avisoDeNinguno()).not.toBeNull();

    // Otra carga de la página: lo que dijo la anterior ya no vale.
    recibir({ type: 'cms:ready' });
    expect(avisoDeNinguno()).toBeNull();
  });
});

describe('el arranque', () => {
  it('T-351-20: el iframe no carga hasta que el panel escucha', () => {
    // En el HTML del servidor no hay nadie escuchando todavía: si la web cargara ya, su
    // `cms:ready` se perdería y no lo repite.
    const html = renderToString(
      <PreviewFrame src={`${WEB}/`} entryKey="hero" valores={{}} origenDestino={WEB} />
    );
    expect(html).toContain('<iframe');
    expect(html).not.toContain(WEB);

    // Y una vez montado, sí.
    expect(screen.getByTitle('Vista previa de tu web')).toHaveAttribute('src', `${WEB}/`);
  });
});
