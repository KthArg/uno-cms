import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../support/module-boundary';

/**
 * T-350-11: **las migraciones solo añaden** (spec 22 §4, ADR-1600).
 *
 * Las copias se actualizan sin que nadie mire, y la migración se aplica **antes** de construir. Si
 * la construcción falla después, el código viejo sigue sirviendo la web contra la base nueva: una
 * columna borrada o renombrada la tira, y no hay nadie delante.
 *
 * Lo que haya que quitar se quita en dos entregas: primero el código deja de usarlo, y más tarde se
 * borra, con la migración apuntada aquí y su motivo.
 */
const PERMITIDAS: Record<string, string> = {};

const ROMPE: readonly (readonly [string, RegExp])[] = [
  ['borra una tabla o una columna', /\bDROP\s+(TABLE|COLUMN|TYPE|SCHEMA)\b/i],
  ['renombra', /\bRENAME\b/i],
  ['cambia el tipo de una columna', /\bALTER\s+COLUMN\s+\S+\s+(SET\s+DATA|TYPE)\b/i],
  ['exige una columna que podía faltar', /\bSET\s+NOT\s+NULL\b/i],
  ['quita un valor por defecto', /\bDROP\s+DEFAULT\b/i],
  ['borra filas', /\b(TRUNCATE|DELETE\s+FROM)\b/i],
];

export function loQueRompe(sql: string): string[] {
  return sql
    .replace(/--(?!> statement-breakpoint).*$/gm, '')
    .split(/;|--> statement-breakpoint/)
    .flatMap((sentencia) => [
      ...ROMPE.filter(([, patron]) => patron.test(sentencia)).map(([que]) => que),
      // El código viejo no la conoce, así que sus altas fallarían.
      ...(/\bADD\s+COLUMN\b/i.test(sentencia) &&
      /\bNOT\s+NULL\b/i.test(sentencia) &&
      !/\bDEFAULT\b/i.test(sentencia)
        ? ['añade una columna obligatoria sin valor por defecto']
        : []),
    ]);
}

const DIR = join(REPO_ROOT, 'cms', 'db', 'migrations');
const MIGRACIONES = readdirSync(DIR).filter((f) => f.endsWith('.sql'));

describe('T-350-11 — las migraciones solo añaden', () => {
  it('hay migraciones que mirar', () => {
    expect(MIGRACIONES.length).toBeGreaterThan(5);
  });

  it.each(MIGRACIONES)('%s', (fichero) => {
    if (fichero in PERMITIDAS) return;
    expect(loQueRompe(readFileSync(join(DIR, fichero), 'utf8'))).toEqual([]);
  });

  it.each([
    'DROP TABLE "x";',
    'ALTER TABLE "x" DROP COLUMN "y";',
    'ALTER TABLE "x" RENAME COLUMN "y" TO "z";',
    'ALTER TABLE "x" ALTER COLUMN "y" SET DATA TYPE text;',
    'ALTER TABLE "x" ALTER COLUMN "y" SET NOT NULL;',
    'ALTER TABLE "x" ALTER COLUMN "y" DROP DEFAULT;',
    'DELETE FROM "x";',
    'ALTER TABLE "x" ADD COLUMN "y" text NOT NULL;',
  ])('reconoce %s', (sql) => {
    expect(loQueRompe(sql)).toHaveLength(1);
  });

  it.each([
    'ALTER TABLE "x" ADD COLUMN "y" text;',
    `ALTER TABLE "x" ADD COLUMN "y" text DEFAULT '' NOT NULL;`,
    'DROP INDEX "x";',
    '-- DROP TABLE "x";',
  ])('deja pasar %s', (sql) => {
    expect(loQueRompe(sql)).toEqual([]);
  });
});
