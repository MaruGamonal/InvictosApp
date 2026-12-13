import type { ProvinciaConCiudades } from './BuscadorCiudad';

/**
 * "Rosario, Santa Fe" a partir del id que guarda el formulario.
 *
 * Existe para el buscador de direcciones: la ciudad es lo que desambigua
 * una calle. "Pellegrini 1500" existe en media Argentina, y sin ella
 * Nominatim devolvía la de otra provincia — o nada. El formulario ya la
 * tiene elegida en el campo de arriba; lo único que faltaba era
 * pasársela.
 *
 * Devuelve `undefined` si todavía no eligió ciudad, que es lo que el
 * buscador espera para no pegar una coma suelta al final de la
 * consulta.
 */
export function nombreDeCiudadElegida(
  provincias: ProvinciaConCiudades[],
  ciudadId: string,
): string | undefined {
  if (!ciudadId) return undefined;
  for (const provincia of provincias) {
    const ciudad = provincia.ciudades.find((c) => c.id === ciudadId);
    if (ciudad) return `${ciudad.nombre}, ${provincia.nombre}`;
  }
  return undefined;
}
