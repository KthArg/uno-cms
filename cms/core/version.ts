import 'server-only';
import { unstable_cache } from 'next/cache';
import { z } from 'zod';
import instalada from '@/cms/version-instalada.json';
import type { VersionParaElPanel } from '@/cms/ui/EstadoDeLaVersion';

/**
 * Compara la versión de uno-cms que lleva esta copia con la última publicada (spec 22 §5).
 *
 * Se piden los commits y no `/compare`, que trae además el contenido de cada fichero cambiado. Sin
 * credenciales, que uno-cms es público: lo único que sale de aquí es que alguien pregunta.
 */
const ULTIMOS_CAMBIOS = 'https://api.github.com/repos/KthArg/uno-cms/commits?sha=main&per_page=50';

const HORA_EN_SEGUNDOS = 60 * 60;

/** El inicio del panel espera a esto, así que no puede esperar mucho. */
const ESPERA_MS = 3000;

const Cambios = z
  .array(
    z.object({
      sha: z.string(),
      commit: z.object({ committer: z.object({ date: z.string().datetime() }) }),
    })
  )
  .min(1);

/** De la lista de commits, del más nuevo al más viejo, a lo que se cuenta en el panel. */
export function compararVersion(respuesta: unknown, commit: string): VersionParaElPanel {
  const leido = Cambios.safeParse(respuesta);
  if (!leido.success) return { estado: 'desconocida' };

  const cambios = leido.data;
  const posicion = cambios.findIndex((cambio) => cambio.sha === commit);
  if (posicion === 0) return { estado: 'al-dia' };

  // Si no aparece es que faltan más de los que se piden. La fecha del más viejo que se ve se queda
  // corta, y para saber que lleva demasiado basta.
  const primeroQueFalta = cambios.at(posicion === -1 ? -1 : posicion - 1);
  if (primeroQueFalta === undefined) return { estado: 'desconocida' };

  return { estado: 'pendiente', desde: Date.parse(primeroQueFalta.commit.committer.date) };
}

export async function preguntarPorLaVersion(commit: string): Promise<VersionParaElPanel> {
  try {
    const respuesta = await fetch(ULTIMOS_CAMBIOS, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'uno-cms' },
      signal: AbortSignal.timeout(ESPERA_MS),
      // La caché la pone `unstable_cache`, que guarda también los fallos: GitHub limita las
      // peticiones por IP, y sin eso cada visita al inicio esperaría otra negativa.
      cache: 'no-store',
    });
    if (!respuesta.ok) return { estado: 'desconocida' };

    return compararVersion(await respuesta.json(), commit);
  } catch {
    return { estado: 'desconocida' };
  }
}

/** `null` cuando esta copia no se actualiza sola, y entonces no se pregunta nada a nadie. */
export async function estadoDeLaVersion(
  commit: string | null = instalada.commit
): Promise<VersionParaElPanel | null> {
  if (commit === null) return null;

  return unstable_cache(() => preguntarPorLaVersion(commit), ['version-de-uno-cms', commit], {
    revalidate: HORA_EN_SEGUNDOS,
  })();
}
