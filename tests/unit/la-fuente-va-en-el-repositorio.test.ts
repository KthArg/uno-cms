import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../support/module-boundary';

/**
 * T-354-1 y T-354-2: **construir no depende de Google** (spec 24, ADR-1800).
 *
 * `next/font/google` descarga la fuente en cada construcción, y una respuesta rara tumbó un job de
 * CI y un despliegue de Vercel. Volver a él es una línea que funciona a la primera en la máquina de
 * quien la escribe, así que no lo cazaría nada más que esto.
 */

/** Donde hay código que entra en el build. */
const ARBOLES = ['app', 'cms', 'components'];

/**
 * La landing es **de cada copia** (spec 23): un test del producto que se pusiera rojo por la fuente
 * que elija una copia le pararía las actualizaciones. Lo que arriesga está dicho en
 * `docs/DEVELOPER.md`.
 */
const DE_LA_COPIA = ['app/(site)', 'components/site'];

/** Entre comillas: así lo escribe un `import`, y no un comentario que lo nombre con acentos graves. */
const FUENTE_DE_GOOGLE = /['"]@?next\/font\/google['"]/;

function ficherosDeCodigo(directorio: string): string[] {
  return readdirSync(directorio, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(directorio, entrada.name);
    if (entrada.isDirectory()) return ficherosDeCodigo(ruta);
    return /\.[cm]?[jt]sx?$/.test(entrada.name) ? [ruta] : [];
  });
}

const FICHEROS = ARBOLES.flatMap((arbol) => ficherosDeCodigo(join(REPO_ROOT, arbol)))
  .map((ruta) => relative(REPO_ROOT, ruta).replaceAll('\\', '/'))
  .filter((ruta) => !DE_LA_COPIA.some((carpeta) => ruta.startsWith(`${carpeta}/`)));

describe('T-354-1 — nada del producto descarga una fuente al construir', () => {
  it('se está mirando el fichero que la declara', () => {
    // Sin esto, un cambio de carpetas dejaría la lista vacía y el caso de abajo en verde.
    expect(FICHEROS).toContain('app/fuente.ts');
  });

  it('ningún fichero importa `next/font/google`', () => {
    const culpables = FICHEROS.filter((ruta) =>
      FUENTE_DE_GOOGLE.test(readFileSync(join(REPO_ROOT, ruta), 'utf8'))
    );

    expect(
      culpables,
      'Descarga la fuente en cada build. Usa `next/font/local` con el fichero en app/fuentes (ADR-1800).'
    ).toEqual([]);
  });
});

describe('T-354-2 — los ficheros y su licencia viajan juntos', () => {
  const declarados = [
    ...readFileSync(join(REPO_ROOT, 'app/fuente.ts'), 'utf8').matchAll(/src: '\.\/([^']+)'/g),
  ].map((coincidencia) => coincidencia[1] ?? '');

  it('`app/fuente.ts` declara los dos juegos de caracteres', () => {
    expect(declarados).toEqual([
      'fuentes/schibsted-grotesk-latin.woff2',
      'fuentes/schibsted-grotesk-latin-ext.woff2',
    ]);
  });

  it.each(declarados)('%s es un woff2', (ruta) => {
    // La firma y no la extensión: si git tratara el fichero como texto, seguiría llamándose igual.
    const bytes = readFileSync(join(REPO_ROOT, 'app', ruta));
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('wOF2');
    // La cabecera lleva el tamaño total: un fichero cortado o reescrito no cuadra.
    expect(bytes.readUInt32BE(8)).toBe(bytes.length);
  });

  it('la licencia está al lado, con su copyright', () => {
    // Es la condición 2 de la OFL para poder redistribuirlos.
    const licencia = join(REPO_ROOT, 'app/fuentes/OFL.txt');
    expect(existsSync(licencia)).toBe(true);

    const texto = readFileSync(licencia, 'utf8');
    expect(texto).toContain('Copyright 2023 The Schibsted-Grotesk Project Authors');
    expect(texto).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });
});
