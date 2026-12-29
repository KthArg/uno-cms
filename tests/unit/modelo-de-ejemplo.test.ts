import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sinComentarios } from '../support/codigo';
import { REPO_ROOT } from '../support/module-boundary';
import { DEL_EJEMPLO } from '../e2e/support/del-ejemplo';

/** T-356-2 a T-356-4: los tests del producto no dependen de la web de cada copia (spec 23). */

const leer = (...ruta: string[]) =>
  readFileSync(join(REPO_ROOT, ...ruta), 'utf8').replaceAll('\r\n', '\n');

/**
 * Lo que solo se exige en uno-cms. Una copia tiene su modelo, y sus tests propios importan su web y
 * nombran lo suyo: exigírselo le pararía las actualizaciones por hacer lo que debe.
 *
 * `GITHUB_REPOSITORY` lo pone GitHub Actions: en local estos casos se saltan.
 */
const EN_UNO_CMS = process.env['GITHUB_REPOSITORY'] === 'KthArg/uno-cms';

/** Las claves y los nombres visibles que solo existen en el modelo de ejemplo. */
const DEL_MODELO =
  /\b(hero|testimonials|faqs)\b|\b(Portada|Testimonios|Preguntas frecuentes|Sobre nosotros)\b/;

describe('T-356-2 — el modelo de los tests es el de fábrica', () => {
  it
    .runIf(EN_UNO_CMS)
    .each([
      ['cms.config.ts', 'cms.config.ts'],
      ...['About', 'Faqs', 'Hero', 'Testimonials'].map((n) => [
        `${n}.tsx`,
        `components/site/${n}.tsx`,
      ]),
    ])('tests/ejemplo/%s es igual que %s', (copia, original) => {
    expect(leer('tests/ejemplo', copia!)).toBe(leer(original!));
  });
});

describe('T-356-3 — los e2e que dependen del modelo de ejemplo están en la lista', () => {
  const E2E = readdirSync(join(REPO_ROOT, 'tests/e2e')).filter((f) => f.endsWith('.spec.ts'));
  const declarados = DEL_EJEMPLO.map((patron) => patron.replace('**/', ''));

  it.runIf(EN_UNO_CMS)('todos los que lo nombran', () => {
    const nombran = E2E.filter((f) => DEL_MODELO.test(sinComentarios(leer('tests/e2e', f))));

    expect(nombran.length).toBeGreaterThan(5);
    expect(nombran.filter((f) => !declarados.includes(f))).toEqual([]);
  });

  it('y ninguno que ya no exista', () => {
    expect(declarados.filter((f) => !E2E.includes(f))).toEqual([]);
  });
});

describe('T-356-4 — las demás suites no tocan la landing', () => {
  it.runIf(EN_UNO_CMS)('nadie importa `components/site`', () => {
    const culpables = ['unit', 'ui', 'integration'].flatMap((suite) =>
      readdirSync(join(REPO_ROOT, 'tests', suite))
        .filter((f) => /\.tsx?$/.test(f))
        .filter((f) => /(from|import\()\s*'@\/components\/site/.test(leer('tests', suite, f)))
        .map((f) => `${suite}/${f}`)
    );

    expect(culpables, 'impórtalo de `@/tests/ejemplo`').toEqual([]);
  });
});
