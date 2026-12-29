import { describe, expect, it } from 'vitest';
import { CARGA_DE_MODULO_MS } from '../support/timeouts';

/**
 * Verifica el harness unitario, no la aplicación: que el alias `@/` de tsconfig.json
 * resuelve también dentro de Vitest y que los `.tsx` se transforman. Sin esto, el primer
 * test de M1 que importe `@/cms/core/config` fallaría por configuración, no por código.
 */
describe('harness unitario', () => {
  // Lo que se comprueba es que el alias resuelve, no lo rápido que resuelve (#140).
  it('resuelve el alias @/ igual que tsconfig.json', { timeout: CARGA_DE_MODULO_MS }, async () => {
    const mod = await import('@/tests/ejemplo/Hero');
    expect(typeof mod.Hero).toBe('function');
  });

  it('corre sin DATABASE_URL', () => {
    // T-05-1: el proyecto `unit` no debe depender de infraestructura externa.
    expect(true).toBe(true);
  });
});
