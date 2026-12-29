// isomorphic: solo presentación. El dato llega calculado desde la página.
import { haceCuanto } from './EstadoDelAviso';
import { Icono } from './iconos';

/**
 * Si este panel lleva lo último de UnoCMS (spec 22 §5, ADR-1600).
 *
 * `null` es «este despliegue no se actualiza solo», y entonces no se pinta nada: decirle a alguien
 * que hay una versión nueva que nadie le va a instalar es darle un problema sin salida.
 */
export type VersionParaElPanel =
  | { readonly estado: 'al-dia' }
  | { readonly estado: 'desconocida' }
  /** `desde` es cuándo salió lo primero que falta, en milisegundos. */
  | { readonly estado: 'pendiente'; readonly desde: number };

/**
 * A partir de cuándo «está llegando» deja de ser verdad. Se mira una vez al día y la CI tarda
 * minutos, así que tres días sin entrar son tres intentos que no han servido.
 */
export const ATASCADA_A_PARTIR_DE_MS = 3 * 24 * 60 * 60 * 1000;

export function EstadoDeLaVersion({
  version,
  ahora,
  completo = false,
}: {
  readonly version: VersionParaElPanel | null;
  readonly ahora: number;
  /** En Ajustes se dice siempre algo; en el inicio, solo cuando hay algo que contar. */
  readonly completo?: boolean;
}) {
  if (version === null) return null;

  if (version.estado === 'pendiente') {
    if (ahora - version.desde > ATASCADA_A_PARTIR_DE_MS) {
      return (
        <p className="mt-2 flex items-start gap-2 text-sm text-pendiente-tinta">
          <Icono de="alerta" tamano={16} className="mt-0.5 shrink-0 text-pendiente-tinta" />
          <span>
            Hay una versión nueva de UnoCMS desde {haceCuanto(version.desde, ahora)} y no se ha
            podido instalar sola. Tu web sigue funcionando igual. Avisa a quien la mantiene.
          </span>
        </p>
      );
    }

    return (
      <p className="mt-2 flex items-start gap-2 text-sm text-tinta-suave">
        <Icono de="conCambios" tamano={16} className="mt-0.5 shrink-0 text-tinta-tenue" />
        <span>Hay una versión nueva de UnoCMS. Se instala sola en cuanto pase las pruebas.</span>
      </p>
    );
  }

  if (!completo) return null;

  return (
    <p className="mt-2 flex items-start gap-2 text-sm text-tinta-suave">
      {version.estado === 'al-dia' ? (
        <>
          <Icono de="publicado" tamano={16} className="mt-0.5 shrink-0 text-publicado-tinta" />
          <span>Tienes la última versión de UnoCMS.</span>
        </>
      ) : (
        <span>Ahora mismo no se puede comprobar si hay una versión nueva de UnoCMS.</span>
      )}
    </p>
  );
}
