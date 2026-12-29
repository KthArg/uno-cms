/** El contrato del script, para importarlo desde los tests. Ver `medios-huerfanos.d.mts`. */

export const FICHERO_DE_VERSION: string;

export function esDeLaCopia(ruta: string): boolean;

export function versionMayor(a: string, b: string): string | null;

export function mezclarPaquete(
  base: Record<string, unknown>,
  copia: Record<string, unknown>,
  producto: Record<string, unknown>
): { paquete: Record<string, unknown>; choques: string[] };

export type ResultadoDeTraer =
  | { estado: 'al-dia' | 'ya-probado' | 'sin-historia' }
  | { estado: 'listo'; punta: string; cambios: string[]; deLaCopia: string[] }
  | { estado: 'choca'; punta: string; cambios: string[]; chocan: string[] };

export function traerLoNuevo(opciones: {
  raiz: string;
  de: string;
  ramaPrevia?: string;
  repetir?: boolean;
  alRegenerar?: (raiz: string) => void;
}): ResultadoDeTraer;

export function explicar(resultado: ResultadoDeTraer): string;
