import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  esDeLaCopia,
  explicar,
  FICHERO_DE_VERSION,
  mezclarPaquete,
  traerLoNuevo,
  versionMayor,
} from '@/scripts/traer-lo-nuevo.mjs';

/**
 * T-350-1 … T-350-8 (spec 22 §6), contra repositorios de git de verdad.
 *
 * `producto` hace de uno-cms y `copia` sale de él, que es como nacen las copias. Un doble de git
 * solo probaría lo que creemos que hace git con un choque.
 */

let raiz: string;
let producto: string;
let copia: string;

const git = (donde: string, ...args: string[]) =>
  execFileSync('git', args, { cwd: donde, encoding: 'utf8' }).trim();

function cambiar(donde: string, mensaje: string, ficheros: Record<string, string | null>) {
  for (const [ruta, texto] of Object.entries(ficheros)) {
    const destino = join(donde, ruta);
    if (texto === null) rmSync(destino);
    else {
      mkdirSync(dirname(destino), { recursive: true });
      writeFileSync(destino, texto);
    }
  }
  git(donde, 'add', '--all');
  git(donde, 'commit', '--quiet', '-m', mensaje);
  return git(donde, 'rev-parse', 'HEAD');
}

function firmar(donde: string, nombre: string, correo: string) {
  git(donde, 'config', 'user.name', nombre);
  git(donde, 'config', 'user.email', correo);
  git(donde, 'config', 'commit.gpgsign', 'false');
  git(donde, 'config', 'core.autocrlf', 'false');
}

const leer = (ruta: string) => readFileSync(join(copia, ruta), 'utf8');
const alRegenerar = vi.fn();

function traer(extra: { ramaPrevia?: string; repetir?: boolean } = {}) {
  git(copia, 'fetch', '--quiet', 'origin');
  return traerLoNuevo({ raiz: copia, de: 'refs/remotes/origin/main', alRegenerar, ...extra });
}

beforeEach(() => {
  alRegenerar.mockReset();
  raiz = mkdtempSync(join(tmpdir(), 'unocms-traer-'));
  producto = join(raiz, 'producto');
  copia = join(raiz, 'copia');

  mkdirSync(producto);
  git(producto, 'init', '--quiet', '--initial-branch=main');
  firmar(producto, 'Producto', 'producto@example.com');
  cambiar(producto, 'chore: inicio', {
    [FICHERO_DE_VERSION]: '{\n  "commit": null\n}\n',
    'cms/nucleo.ts': 'uno\n',
    'components/site/Hero.tsx': 'hero de ejemplo\n',
    'app/(site)/page.tsx': 'página de ejemplo\n',
    'package.json': '{\n  "name": "uno-cms"\n}\n',
    'pnpm-lock.yaml': 'lock\n',
  });

  git(raiz, 'clone', '--quiet', '-c', 'core.autocrlf=false', producto, copia);
  firmar(copia, 'Dueña', 'duena@example.com');
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(raiz, { recursive: true, force: true });
});

describe('traer lo nuevo a una copia', () => {
  it('T-350-1: sin choques, mezcla las dos historias y apunta la versión', () => {
    const suyo = cambiar(copia, 'feat: mi web', { 'components/site/Hero.tsx': 'mi hero\n' });
    const punta = cambiar(producto, 'fix(auth): algo gordo (#12)', { 'cms/nucleo.ts': 'dos\n' });

    const resultado = traer();

    expect(resultado).toEqual({
      estado: 'listo',
      punta,
      cambios: ['fix(auth): algo gordo'],
      deLaCopia: [],
    });
    expect(leer('cms/nucleo.ts')).toBe('dos\n');
    expect(leer('components/site/Hero.tsx')).toBe('mi hero\n');
    expect(JSON.parse(leer(FICHERO_DE_VERSION))).toEqual({ commit: punta });
    expect(git(copia, 'log', '-1', '--format=%P')).toBe(`${suyo} ${punta}`);
    expect(git(copia, 'status', '--porcelain')).toBe('');

    const mensaje = git(copia, 'log', '-1', '--format=%B');
    expect(mensaje).toContain('trae de uno-cms un cambio');
    // `#12` enlazaría al issue 12 de la copia, que es otra cosa.
    expect(mensaje).not.toContain('#12');
  });

  it('T-350-1: firma con quien firmó lo último de la copia, sin contar a los bots', () => {
    cambiar(copia, 'feat: mi web', { 'components/site/Hero.tsx': 'mi hero\n' });
    firmar(copia, 'dependabot[bot]', 'bot@example.com');
    cambiar(copia, 'chore(deps): algo', { 'otro.txt': 'x\n' });
    cambiar(producto, 'fix: algo', { 'cms/nucleo.ts': 'dos\n' });

    traer();

    expect(git(copia, 'log', '-1', '--format=%an %ae %cn %ce')).toBe(
      'Dueña duena@example.com Dueña duena@example.com'
    );
  });

  it('T-350-1: funciona donde git no sabe quién eres, como en los servidores de GitHub', () => {
    cambiar(copia, 'feat: mi web', { 'components/site/Hero.tsx': 'mi hero\n' });
    cambiar(producto, 'fix: algo', { 'cms/nucleo.ts': 'dos\n' });

    // Sin esto pasaría en cualquier máquina de trabajo, que tiene su nombre puesto: así se coló.
    git(copia, 'config', '--unset', 'user.name');
    git(copia, 'config', '--unset', 'user.email');
    git(copia, 'config', 'user.useConfigOnly', 'true');
    const vacio = join(raiz, 'sin-identidad');
    writeFileSync(vacio, '');
    vi.stubEnv('GIT_CONFIG_GLOBAL', vacio);
    vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');

    expect(traer().estado).toBe('listo');
    expect(git(copia, 'log', '-1', '--format=%an %cn')).toBe('Dueña Dueña');
  });

  it('T-350-2: si choca un fichero de la copia, se queda entero el suyo y se dice', () => {
    cambiar(copia, 'feat: mi portada', { 'app/(site)/page.tsx': 'mi página\n' });
    cambiar(producto, 'feat: idiomas', {
      'app/(site)/page.tsx': 'página con idiomas\n',
      'cms/nucleo.ts': 'dos\n',
    });

    expect(traer()).toMatchObject({ estado: 'listo', deLaCopia: ['app/(site)/page.tsx'] });
    expect(leer('app/(site)/page.tsx')).toBe('mi página\n');
    expect(leer('cms/nucleo.ts')).toBe('dos\n');
    expect(git(copia, 'log', '-1', '--format=%B')).toContain('- app/(site)/page.tsx');
  });

  it('T-350-3: lo que la copia borró sigue borrado aunque uno-cms lo cambie', () => {
    cambiar(copia, 'chore: sin landing de ejemplo', { 'components/site/Hero.tsx': null });
    cambiar(producto, 'fix: hero', { 'components/site/Hero.tsx': 'hero mejor\n' });

    expect(traer()).toMatchObject({ estado: 'listo', deLaCopia: ['components/site/Hero.tsx'] });
    expect(existsSync(join(copia, 'components/site/Hero.tsx'))).toBe(false);
  });

  it('T-350-4: si choca algo del producto, no hay commit y el árbol queda como estaba', () => {
    const antes = cambiar(copia, 'fix: a mano', {
      'cms/nucleo.ts': 'mío\n',
      'app/(site)/page.tsx': 'mi página\n',
    });
    cambiar(producto, 'fix: de verdad', {
      'cms/nucleo.ts': 'suyo\n',
      'app/(site)/page.tsx': 'otra\n',
    });

    const resultado = traer();

    expect(resultado).toMatchObject({ estado: 'choca', chocan: ['cms/nucleo.ts'] });
    expect(git(copia, 'rev-parse', 'HEAD')).toBe(antes);
    expect(git(copia, 'status', '--porcelain')).toBe('');
    expect(explicar(resultado)).toContain('`cms/nucleo.ts`');
    expect(explicar(resultado)).toContain('fix: de verdad');
  });

  it('T-350-5: sin nada nuevo no hace nada, y si la versión apuntada era otra la corrige', () => {
    const punta = git(producto, 'rev-parse', 'HEAD');

    expect(traer()).toMatchObject({ estado: 'listo', cambios: [] });
    expect(JSON.parse(leer(FICHERO_DE_VERSION))).toEqual({ commit: punta });

    const despues = git(copia, 'rev-parse', 'HEAD');
    expect(traer()).toEqual({ estado: 'al-dia' });
    expect(git(copia, 'rev-parse', 'HEAD')).toBe(despues);
  });

  it('T-350-6: lo que ya se probó no se repite, salvo que se pida o haya algo más', () => {
    const ramaPrevia = 'refs/heads/probada';
    cambiar(producto, 'fix: uno', { 'cms/nucleo.ts': 'dos\n' });
    traer();
    git(copia, 'branch', 'probada');
    git(copia, 'reset', '--quiet', '--hard', 'HEAD~1');

    expect(traer({ ramaPrevia })).toEqual({ estado: 'ya-probado' });
    expect(traer({ ramaPrevia, repetir: true }).estado).toBe('listo');
    git(copia, 'reset', '--quiet', '--hard', 'HEAD~1');

    // Algo más en uno-cms: se vuelve a intentar.
    cambiar(producto, 'fix: dos', { 'cms/nucleo.ts': 'tres\n' });
    expect(traer({ ramaPrevia }).estado).toBe('listo');
    git(copia, 'reset', '--quiet', '--hard', 'HEAD~1');
  });

  it('T-350-6: y si lo que cambió fue la copia, también se vuelve a intentar', () => {
    cambiar(producto, 'fix: uno', { 'cms/nucleo.ts': 'dos\n' });
    traer();
    git(copia, 'branch', 'probada');
    git(copia, 'reset', '--quiet', '--hard', 'HEAD~1');
    cambiar(copia, 'fix: lo que fallaba', { 'tests/a.test.ts': 'arreglado\n' });

    expect(traer({ ramaPrevia: 'refs/heads/probada' }).estado).toBe('listo');
  });

  it('T-350-7: sin historia común lo dice y no toca nada', () => {
    git(copia, 'checkout', '--quiet', '--orphan', 'suelta');
    git(copia, 'commit', '--quiet', '-m', 'primer commit del botón de Vercel');
    const antes = git(copia, 'rev-parse', 'HEAD');

    const resultado = traer();

    expect(resultado).toEqual({ estado: 'sin-historia' });
    expect(git(copia, 'rev-parse', 'HEAD')).toBe(antes);
    expect(explicar(resultado)).toContain('primera mezcla a mano');
  });

  it('con cambios sin commitear se niega, en vez de llevárselos en la mezcla', () => {
    writeFileSync(join(copia, 'cms/nucleo.ts'), 'a medias\n');

    expect(() => traer()).toThrow(/sin commitear/);
    expect(leer('cms/nucleo.ts')).toBe('a medias\n');
  });

  it('T-350-8: package.json y lockfile chocan, se mezclan y se regenera el lockfile', () => {
    cambiar(copia, 'chore: mis dependencias', {
      'package.json': '{\n  "name": "mi-web",\n  "dependencies": { "mia": "1.0.0" }\n}\n',
      'pnpm-lock.yaml': 'lock mío\n',
    });
    cambiar(producto, 'chore: suyas', {
      'package.json': '{\n  "name": "uno-cms",\n  "dependencies": { "suya": "2.0.0" }\n}\n',
      'pnpm-lock.yaml': 'lock suyo\n',
    });

    expect(traer().estado).toBe('listo');
    expect(JSON.parse(leer('package.json'))).toEqual({
      name: 'mi-web',
      dependencies: { mia: '1.0.0', suya: '2.0.0' },
    });
    expect(alRegenerar).toHaveBeenCalledTimes(1);
  });

  it('T-350-8: si las dependencias son las de uno-cms, el lockfile no se toca', () => {
    cambiar(producto, 'chore: suyas', { 'pnpm-lock.yaml': 'lock suyo\n' });

    expect(traer().estado).toBe('listo');
    expect(alRegenerar).not.toHaveBeenCalled();
  });
});

describe('T-350-8 — package.json, clave a clave', () => {
  it('cada lado conserva lo que cambió, y lo que quita uno se va', () => {
    const base = { name: 'a', scripts: { x: '1', y: '1' }, overrides: { viejo: '1' } };

    expect(
      mezclarPaquete(
        base,
        { name: 'mi-web', scripts: { x: '1', y: '1', z: '1' }, overrides: {} },
        { name: 'a', scripts: { x: '2', y: '1' }, overrides: { viejo: '1' } }
      )
    ).toEqual({
      paquete: { name: 'mi-web', scripts: { x: '2', y: '1', z: '1' }, overrides: {} },
      choques: [],
    });
  });

  it('en una dependencia que subieron los dos gana la mayor, venga de donde venga', () => {
    const con = (next: string, react: string) => ({ dependencies: { next, react } });

    expect(
      mezclarPaquete(con('15.5.9', '19.0.0'), con('15.5.31', '19.9.0'), con('15.5.28', '19.10.0'))
    ).toEqual({ paquete: con('15.5.31', '19.10.0'), choques: [] });
  });

  it('fuera de las dependencias, dos cambios distintos son un choque', () => {
    expect(
      mezclarPaquete(
        { scripts: { build: 'a' } },
        { scripts: { build: 'b' } },
        { scripts: { build: 'c' } }
      ).choques
    ).toEqual(['scripts › build']);
  });

  it('dos versiones que no se pueden comparar son un choque', () => {
    expect(versionMayor('5.0.0-beta.32', '5.0.0')).toBeNull();
    expect(versionMayor('^1.0.0', '2.0.0')).toBeNull();
    expect(
      mezclarPaquete(
        { dependencies: { a: '1.0.0' } },
        { dependencies: { a: '5.0.0-beta.32' } },
        { dependencies: { a: '5.0.0' } }
      ).choques
    ).toEqual(['dependencies › a']);
  });

  it('las listas suman lo de los dos y pierden lo que quitó cualquiera', () => {
    expect(
      mezclarPaquete(
        { l: ['viejo', 'fijo'] },
        { l: ['fijo', 'mío'] },
        { l: ['viejo', 'fijo', 'suyo'] }
      ).paquete
    ).toEqual({ l: ['fijo', 'mío', 'suyo'] });
  });
});

describe('qué es de la copia', () => {
  it.each(['cms.config.ts', 'app/(site)/page.tsx', 'tests/e2e/a.spec.ts', 'scripts/seed-demo.mjs'])(
    '%s sí',
    (ruta) => expect(esDeLaCopia(ruta)).toBe(true)
  );

  // Quedarse con lo de la copia aquí sería perder en silencio el arreglo que se venía a traer.
  it.each([
    'cms/auth/config.ts',
    'cms.config.ts.bak',
    'middleware.ts',
    'app/admin/login/page.tsx',
    'app/api/health/route.ts',
    'next.config.ts',
    '.github/workflows/ci.yml',
    'scripts/migrar-al-desplegar.mjs',
  ])('%s no', (ruta) => expect(esDeLaCopia(ruta)).toBe(false));
});
