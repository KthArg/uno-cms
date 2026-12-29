import { afterEach, describe, expect, it, vi } from 'vitest';
import instalada from '@/cms/version-instalada.json';
import { compararVersion, estadoDeLaVersion, preguntarPorLaVersion } from '@/cms/core/version';

/** T-350-12: el estado de la versión que lleva una copia (spec 22 §5). */

const cambio = (sha: string, date: string) => ({ sha, commit: { committer: { date } } });

const CAMBIOS = [
  cambio('c', '2026-03-03T00:00:00Z'),
  cambio('b', '2026-03-02T00:00:00Z'),
  cambio('a', '2026-03-01T00:00:00Z'),
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('T-350-12 — comparar con lo último de uno-cms', () => {
  it('lleva lo último', () => {
    expect(compararVersion(CAMBIOS, 'c')).toEqual({ estado: 'al-dia' });
  });

  it('le falta algo, y cuenta desde lo primero que le falta, no desde lo último', () => {
    expect(compararVersion(CAMBIOS, 'a')).toEqual({
      estado: 'pendiente',
      desde: Date.parse('2026-03-02T00:00:00Z'),
    });
  });

  it('si la suya ni aparece, cuenta desde lo más viejo que se ve', () => {
    expect(compararVersion(CAMBIOS, 'muy-vieja')).toEqual({
      estado: 'pendiente',
      desde: Date.parse('2026-03-01T00:00:00Z'),
    });
  });

  it.each([[[]], [{ message: 'API rate limit exceeded' }], [null], [[{ sha: 'c' }]]])(
    'con una respuesta que no es la esperada no afirma nada: %j',
    (respuesta) => {
      expect(compararVersion(respuesta, 'c')).toEqual({ estado: 'desconocida' });
    }
  );

  it('sin red, o si GitHub dice que no, tampoco', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('sin red')));
    expect(await preguntarPorLaVersion('c')).toEqual({ estado: 'desconocida' });

    // Con un cuerpo que sí se entendería, para que lo que decida sea el código.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(CAMBIOS, { status: 403 })));
    expect(await preguntarPorLaVersion('c')).toEqual({ estado: 'desconocida' });
  });

  it('con una respuesta buena la compara', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(CAMBIOS)));
    expect(await preguntarPorLaVersion('c')).toEqual({ estado: 'al-dia' });
  });

  it('sin versión apuntada no existe la función, y no se pregunta a nadie', async () => {
    const pedir = vi.fn();
    vi.stubGlobal('fetch', pedir);

    expect(await estadoDeLaVersion(null)).toBeNull();
    expect(pedir).not.toHaveBeenCalled();
  });

  it('el fichero trae una clave `commit`, que es la que escribe el script', () => {
    expect(instalada).toHaveProperty('commit');
  });
});
