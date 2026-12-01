import { motivoDelFallo } from './avisos/motivoDelFallo';

/**
 * Pedirle resultados a una ruta de búsqueda y devolver su lista, o
 * lanzar con el motivo que mandó el servidor.
 *
 * Existe porque los dos buscadores hacían lo mismo y el paso fácil de
 * equivocar es uno solo: la envoltura de la API es `{ ok, data }`
 * (`10`, 2.4), y leer mal esa clave **no da error** — deja la lista
 * vacía y la pantalla dice que no existe nadie, que es la respuesta
 * equivocada más creíble que puede dar un buscador. Escrito una vez,
 * se equivoca en un solo lugar o en ninguno.
 */
export async function buscarEnApi<T>(
  url: string,
  campo: string,
  signal: AbortSignal,
  mensajeDeFallo: string,
): Promise<T[]> {
  const respuesta = await fetch(url, { signal });
  const cuerpo = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    throw new Error(motivoDelFallo(cuerpo, mensajeDeFallo));
  }
  const datos = (cuerpo as { data?: Record<string, unknown> } | null)?.data;
  const lista = datos?.[campo];
  return Array.isArray(lista) ? (lista as T[]) : [];
}
