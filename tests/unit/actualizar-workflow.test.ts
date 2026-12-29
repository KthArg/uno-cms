import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../support/module-boundary';

/**
 * T-350-9 y T-350-10: el workflow que actualiza las copias (spec 22 §4).
 *
 * Es el único del repositorio que tiene una clave para escribir. Aquí se fija lo que la hace
 * aceptable; que funcione contra GitHub solo se ve en una copia de verdad.
 */

const leer = (nombre: string) =>
  readFileSync(join(REPO_ROOT, '.github', 'workflows', nombre), 'utf8').replaceAll('\r\n', '\n');

const FUENTE = leer('actualizar.yml');
const [, TRAER = '', INSTALAR = ''] = FUENTE.split(/^ {2}(?:traer|instalar):$/m);
const pasos = (job: string) => job.split(/^ {6}- /m).slice(1);

describe('T-350-9 — apagado por defecto y con la clave encerrada', () => {
  it.each([
    ['traer', TRAER],
    ['instalar', INSTALAR],
  ])('%s no arranca sin la variable del repositorio', (_, job) => {
    const condicion = job.slice(job.indexOf('if:'), job.indexOf('runs-on:'));
    expect(condicion).toContain("vars.ACTUALIZACION_AUTOMATICA == 'si' &&");
    expect(condicion).not.toContain('||');
  });

  it.each([
    ['traer', TRAER],
    ['instalar', INSTALAR],
  ])('en %s la clave la ve un solo paso, que solo empuja', (_, job) => {
    const conClave = pasos(job).filter((p) => p.includes('secrets.'));

    expect(conClave).toHaveLength(1);
    expect(conClave[0]).toContain('git push');
    expect(conClave[0]).not.toMatch(/\b(pnpm|node|npx)\b/);
    // Y no está en el `env` del job, que se lo daría a todos.
    expect(job.slice(0, job.indexOf('steps:'))).not.toContain('secrets.');
  });

  it('todas las acciones van ancladas por SHA, también las de GitHub', () => {
    const usos = [...FUENTE.matchAll(/uses: (\S+)/g)].map((m) => m[1]);

    expect(usos.length).toBeGreaterThan(2);
    expect(usos.filter((u) => !/@[0-9a-f]{40}$/.test(u!))).toEqual([]);
  });

  it('parte siempre de la rama principal, aunque se lance a mano desde otra', () => {
    const baja = pasos(TRAER).find((p) => p.includes('actions/checkout@'));

    expect(baja).toContain('ref: ${{ github.event.repository.default_branch || github.ref_name }}');
  });

  it('solo se fuerza la rama de trabajo, nunca la principal', () => {
    const empujes = FUENTE.split('\n').filter((l) => /^\s*git push/.test(l));

    expect(empujes).toHaveLength(3);
    expect(empujes.filter((l) => l.includes('--force'))).toEqual([
      expect.stringContaining('"HEAD:refs/heads/$RAMA"'),
    ]);
    expect(empujes.filter((l) => l.includes('$GITHUB_REF_NAME'))).toHaveLength(1);
  });
});

describe('T-350-10 — se instala lo que se probó', () => {
  it('solo vale la CI de un push de este repositorio', () => {
    expect(INSTALAR).toContain("github.event.workflow_run.event == 'push' &&");
    expect(INSTALAR).toContain(
      'github.event.workflow_run.head_repository.full_name == github.repository &&'
    );
  });

  it('el paso que despliega exige CI en verde y que lo probado siga valiendo', () => {
    const despliega = pasos(INSTALAR).find((p) => p.includes('$GITHUB_REF_NAME"'));

    expect(despliega).toContain(
      "if: steps.valida.outputs.vale == 'si' && env.RESULTADO == 'success'"
    );
    expect(despliega).toContain('"$PROBADO:refs/heads/$GITHUB_REF_NAME"');
    expect(INSTALAR).toContain('git merge-base --is-ancestor HEAD "$PROBADO"');
  });

  it('la CI corre en la rama de la actualización y se llama como la espera este workflow', () => {
    const ci = leer('ci.yml');
    const rama = /^ {2}RAMA: (.+)$/m.exec(FUENTE)?.[1];

    expect(rama).toBeTruthy();
    expect(FUENTE).toContain(`branches: ['${rama}']`);
    expect(ci).toContain(`branches: [main, '${rama}']`);
    expect(ci).toMatch(/^name: CI$/m);
    expect(FUENTE).toContain('workflows: [CI]');
  });
});
