/**
 * Trae lo nuevo de uno-cms a una copia, en un commit de mezcla (spec 22, ADR-1700).
 *
 * Lo ejecuta `.github/workflows/actualizar.yml` **en el repositorio de la copia**, y sirve igual a
 * mano. No empuja nada: deja el commit hecho y dice en qué estado quedó.
 *
 *     git fetch https://github.com/KthArg/uno-cms.git main:refs/remotes/producto/main
 *     node scripts/traer-lo-nuevo.mjs --de refs/remotes/producto/main
 *
 * No importa nada del repositorio a propósito: el workflow ejecuta la versión que hay en uno-cms, no
 * la de la copia, para que un fallo de este script se pueda arreglar sin que lo tenga que traer él.
 */

/* eslint-disable security/detect-non-literal-fs-filename --
   Las rutas son constantes de este fichero, nombres que da git del propio repositorio o argumentos
   de quien lo ejecuta: aquí no llega nada de ningún usuario del CMS. */

import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Dónde queda escrito de qué commit de uno-cms viene la copia. Lo lee `cms/core/version.ts`. */
export const FICHERO_DE_VERSION = 'cms/version-instalada.json';

/**
 * Lo que es de la copia: si choca, se queda **entero** lo suyo.
 *
 * Todo lo que no esté aquí para la actualización. `cms/` no está, y no debe estar: quedarse ahí con
 * lo de la copia sería perder en silencio el arreglo que se venía a traer.
 */
const DE_LA_COPIA = [
  'README.md',
  'cms.config.ts',
  'app/(site)/',
  'app/preview/page.tsx',
  'components/site/',
  'scripts/seed-',
  'tests/',
];

export function esDeLaCopia(ruta) {
  return DE_LA_COPIA.some((suyo) =>
    suyo.endsWith('/') || suyo.endsWith('-') ? ruta.startsWith(suyo) : ruta === suyo
  );
}

const esObjeto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** La mayor de dos versiones `1.2.3` con el mismo prefijo, o `null` si no se pueden comparar. */
export function versionMayor(a, b) {
  const partes = (v) => /^([\^~]?)(\d+)\.(\d+)\.(\d+)$/.exec(v);
  const [x, y] = [partes(a), partes(b)];
  if (x === null || y === null || x[1] !== y[1]) return null;

  for (const i of [2, 3, 4]) {
    if (Number(x[i]) !== Number(y[i])) return Number(x[i]) > Number(y[i]) ? a : b;
  }
  return a;
}

/**
 * Mezcla tres `package.json` clave a clave. Git los mezcla por líneas, y dos dependencias vecinas
 * que suben cada una por su lado le parecen un choque.
 */
export function mezclarPaquete(base, copia, producto) {
  const choques = [];

  function mezclar(b, c, p, ruta) {
    if (igual(c, p) || igual(p, b)) return c;
    if (igual(c, b)) return p;

    if (esObjeto(c) && esObjeto(p)) {
      const antes = esObjeto(b) ? b : {};
      const salida = {};
      for (const clave of new Set([...Object.keys(c), ...Object.keys(p)])) {
        const valor = mezclar(antes[clave], c[clave], p[clave], [...ruta, clave]);
        if (valor !== undefined) salida[clave] = valor;
      }
      return salida;
    }

    if (Array.isArray(c) && Array.isArray(p)) {
      const antes = Array.isArray(b) ? b : [];
      // Lo que quitó cualquiera de los dos se va; lo que añadió cualquiera de los dos se queda.
      return [...new Set([...c, ...p])].filter(
        (v) => !antes.includes(v) || (c.includes(v) && p.includes(v))
      );
    }

    // Las claves `// algo` son comentarios: no cambian lo que se instala.
    if (ruta.at(-1).startsWith('//')) return c ?? p;

    if (/^(dev)?dependencies$/i.test(ruta[0]) && typeof c === 'string' && typeof p === 'string') {
      const mayor = versionMayor(c, p);
      if (mayor !== null) return mayor;
    }

    choques.push(ruta.join(' › '));
    return c;
  }

  return { paquete: mezclar(base, copia, producto, []), choques };
}

/** Regenera el lockfile sin ejecutar nada de lo que se instala. */
function regenerarLockfile(raiz) {
  const resultado = spawnSync(
    'pnpm install --lockfile-only --no-frozen-lockfile --ignore-scripts --ignore-pnpmfile',
    { cwd: raiz, stdio: 'inherit', shell: true }
  );
  if (resultado.status !== 0) throw new Error('pnpm no ha podido regenerar pnpm-lock.yaml');
}

/**
 * @returns `al-dia`, `ya-probado`, `listo`, `choca` o `sin-historia`, con lo que haga falta contar.
 */
export function traerLoNuevo({
  raiz,
  de,
  ramaPrevia,
  repetir = false,
  alRegenerar = regenerarLockfile,
}) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: raiz, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
  const sale = (...args) => spawnSync('git', args, { cwd: raiz }).status === 0;
  const lineas = (texto) => texto.split('\n').filter((l) => l !== '');
  const contiene = (ref, commit) => sale('merge-base', '--is-ancestor', commit, ref);

  if (git('status', '--porcelain', '--untracked-files=no') !== '') {
    throw new Error('Hay cambios sin commitear: la mezcla se los llevaría por delante.');
  }
  if (!sale('merge-base', 'HEAD', de)) return { estado: 'sin-historia' };

  const punta = git('rev-parse', `${de}^{commit}`);
  const rutaDeVersion = join(raiz, FICHERO_DE_VERSION);
  const versionApuntada = () => {
    try {
      return JSON.parse(readFileSync(rutaDeVersion, 'utf8')).commit;
    } catch {
      return undefined;
    }
  };

  const hayNuevo = !contiene('HEAD', punta);
  if (!hayNuevo && versionApuntada() === punta) return { estado: 'al-dia' };

  if (
    !repetir &&
    ramaPrevia !== undefined &&
    sale('rev-parse', '--verify', '--quiet', ramaPrevia) &&
    contiene(ramaPrevia, punta) &&
    contiene(ramaPrevia, 'HEAD')
  ) {
    return { estado: 'ya-probado' };
  }

  // `(#12)` sería un enlace al issue 12 **de la copia**, que es otra cosa.
  const cambios = lineas(git('log', '--no-merges', '--format=%s', `HEAD..${punta}`)).map((s) =>
    s.replace(/\s*\(#\d+\)$/, '')
  );
  const deLaCopia = [];

  /*
   * El commit va a nombre de quien firmó el último de la copia que no sea de un bot. En el plan
   * gratuito, Vercel no despliega un repositorio privado si quien firma no es del equipo.
   */
  const [nombre, correo] = (
    lineas(git('log', '-200', '--first-parent', '--format=%an%x09%ae', 'HEAD')).find(
      (l) => !l.includes('[bot]')
    ) ?? 'uno-cms\tuno-cms@users.noreply.github.com'
  ).split('\t');
  const conFirma = {
    ...process.env,
    GIT_AUTHOR_NAME: nombre,
    GIT_AUTHOR_EMAIL: correo,
    GIT_COMMITTER_NAME: nombre,
    GIT_COMMITTER_EMAIL: correo,
  };

  if (hayNuevo) {
    // Sale con 1 si hay choques, que es lo que se mira a continuación.
    const mezcla = spawnSync('git', ['merge', '--no-commit', '--no-ff', punta], {
      cwd: raiz,
      encoding: 'utf8',
      // También aquí, y no solo en el commit: git exige saber quién eres para empezar a mezclar, y
      // en los servidores de GitHub no hay nadie configurado.
      env: conFirma,
    });
    const chocan = lineas(
      git('diff', '--name-only', '--diff-filter=U', '-z').replaceAll('\0', '\n')
    );

    if (mezcla.status !== 0 && chocan.length === 0) {
      throw new Error(`git no ha podido mezclar: ${mezcla.stderr}`);
    }

    const sinResolver = [];

    for (const ruta of chocan) {
      if (ruta === 'pnpm-lock.yaml') {
        git('checkout', '--theirs', '--', ruta);
      } else if (ruta === 'package.json') {
        const leer = (lado) => JSON.parse(git('show', `:${lado}:package.json`));
        const { paquete, choques } = mezclarPaquete(leer(1), leer(2), leer(3));
        sinResolver.push(...choques.map((c) => `package.json (${c})`));
        writeFileSync(join(raiz, ruta), `${JSON.stringify(paquete, null, 2)}\n`);
      } else if (esDeLaCopia(ruta)) {
        // Si la copia lo borró no hay «nuestro» que sacar: se queda borrado.
        if (sale('cat-file', '-e', `HEAD:${ruta}`)) git('checkout', 'HEAD', '--', ruta);
        else git('rm', '--quiet', '--force', '--', ruta);
        deLaCopia.push(ruta);
      } else {
        sinResolver.push(ruta);
      }
    }

    if (sinResolver.length > 0) {
      git('merge', '--abort');
      return { estado: 'choca', punta, cambios, chocan: sinResolver };
    }

    // También sin choque: git puede haber mezclado por líneas un lockfile que no cuadra con nadie.
    if (!sale('diff', '--quiet', punta, '--', 'package.json', 'pnpm-lock.yaml')) alRegenerar(raiz);
  }

  writeFileSync(rutaDeVersion, `${JSON.stringify({ commit: punta }, null, 2)}\n`);
  git('add', '--', FICHERO_DE_VERSION);
  git('add', '--update');

  const mensaje = [
    cambios.length === 0
      ? 'chore: apunta la versión de uno-cms que lleva esta copia'
      : `merge: trae de uno-cms ${cambios.length === 1 ? 'un cambio' : `${cambios.length} cambios`}`,
    '',
    'Hecho por la actualización automática.',
    ...(cambios.length === 0 ? [] : ['', ...cambios.map((c) => `- ${c}`)]),
    ...(deLaCopia.length === 0
      ? []
      : [
          '',
          'Estos ficheros habían cambiado en los dos lados y se queda el de esta copia:',
          '',
          ...deLaCopia.map((r) => `- ${r}`),
        ]),
  ].join('\n');

  execFileSync('git', ['commit', '--quiet', '--no-verify', '--cleanup=verbatim', '-F', '-'], {
    cwd: raiz,
    input: `${mensaje}\n`,
    env: conFirma,
  });

  return { estado: 'listo', punta, cambios, deLaCopia };
}

/** Lo que se cuenta en el issue cuando no se puede mezclar. */
export function explicar(resultado) {
  if (resultado.estado === 'sin-historia') {
    return [
      'Esta copia no comparte historia con uno-cms, así que no se puede actualizar sola.',
      '',
      'Hace falta una primera mezcla a mano; está contado en `docs/DEVELOPER.md`.',
    ].join('\n');
  }

  return [
    'Hay cambios nuevos de uno-cms que chocan con esta copia. **Lo que está en línea no se ha tocado.**',
    '',
    'Hay que mezclar a mano por estos ficheros:',
    '',
    ...resultado.chocan.map((r) => `- \`${r}\``),
    '',
    'Lo que está esperando:',
    '',
    ...resultado.cambios.map((c) => `- ${c}`),
  ].join('\n');
}

const esEjecucionDirecta =
  process.argv[1] !== undefined && /traer-lo-nuevo\.mjs$/.test(process.argv[1]);

if (esEjecucionDirecta) {
  const valorDe = (nombre) => {
    const i = process.argv.indexOf(nombre);
    return i === -1 ? undefined : process.argv[i + 1];
  };

  const resultado = traerLoNuevo({
    raiz: process.cwd(),
    de: valorDe('--de') ?? 'refs/remotes/producto/main',
    ramaPrevia: valorDe('--rama-previa'),
    repetir: process.argv.includes('--repetir'),
  });

  console.log(JSON.stringify(resultado, null, 2));

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `estado=${resultado.estado}\n`);
  }
  const informe = valorDe('--informe');
  if (informe !== undefined && ['choca', 'sin-historia'].includes(resultado.estado)) {
    writeFileSync(informe, `${explicar(resultado)}\n`);
  }
}
