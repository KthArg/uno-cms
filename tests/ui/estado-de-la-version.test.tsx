import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ATASCADA_A_PARTIR_DE_MS,
  EstadoDeLaVersion,
  type VersionParaElPanel,
} from '@/cms/ui/EstadoDeLaVersion';

/** T-350-13: lo que se pinta con cada estado (spec 22 §5). */

const AHORA = Date.parse('2026-03-10T00:00:00Z');

afterEach(cleanup);

function texto(version: VersionParaElPanel | null, completo = false) {
  return render(<EstadoDeLaVersion version={version} ahora={AHORA} completo={completo} />).container
    .textContent;
}

describe('T-350-13 — el aviso de versión', () => {
  it('sin actualización automática no pinta nada, tampoco en Ajustes', () => {
    expect(texto(null, true)).toBe('');
  });

  it('al día no molesta en el inicio, y en Ajustes sí lo dice', () => {
    expect(texto({ estado: 'al-dia' })).toBe('');
    expect(texto({ estado: 'al-dia' }, true)).toMatch(/la última versión/);
  });

  it('si no se pudo preguntar, no dice que está al día', () => {
    expect(texto({ estado: 'desconocida' })).toBe('');
    expect(texto({ estado: 'desconocida' }, true)).toMatch(/no se puede comprobar/);
  });

  it('algo nuevo dentro de plazo: llega solo', () => {
    texto({ estado: 'pendiente', desde: AHORA - ATASCADA_A_PARTIR_DE_MS });
    expect(screen.getByText(/Se instala sola/)).toBeInTheDocument();
  });

  it('pasado el plazo es un fallo, y dice desde cuándo y qué hacer', () => {
    const salida = texto({ estado: 'pendiente', desde: AHORA - ATASCADA_A_PARTIR_DE_MS - 1 });
    expect(salida).toMatch(/desde hace 3 días y no se ha podido instalar sola/);
    expect(salida).toMatch(/Avisa a quien la mantiene/);
    expect(salida).not.toMatch(/Se instala sola/);
  });
});
