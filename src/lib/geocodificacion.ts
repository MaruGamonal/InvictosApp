import { verificarLimite } from './limiteFrecuencia';

export interface DireccionEncontrada {
  direccion: string;
  latitud: number;
  longitud: number;
}

/**
 * Por qué la lista vino vacía. Antes no existía: las tres razones
 * devolvían `[]` y la pantalla decía siempre lo mismo —"no encontramos
 * ninguna dirección con ese texto"—, que es mentira en dos de los tres
 * casos y la razón por la que "nunca encuentra" era indistinguible de
 * "no existe".
 */
export type MotivoDeBusqueda = 'ok' | 'sin_resultados' | 'ocupado' | 'falla';

export interface ResultadoDeBusqueda {
  resultados: DireccionEncontrada[];
  motivo: MotivoDeBusqueda;
}

interface FilaNominatim {
  display_name: string;
  lat: string;
  lon: string;
}

/**
 * La política de uso de Nominatim pide como mucho ~1 pedido por segundo
 * desde toda la aplicación, así que el límite es global y no por
 * persona. No se sube: subirlo sería incumplirla y que nos bloqueen.
 */
const LIMITE_BUSQUEDA = { maximoIntentos: 2, ventanaMs: 1000 };

/**
 * El tramo con más pinta de dirección: el primero que tenga un número.
 *
 * La gente escribe la cancha antes de la calle —"Complejo Palermo, Av.
 * Dorrego 3200"— y Nominatim con eso devuelve **cero**, aunque "Av.
 * Dorrego 3200" sola la encuentre. Medido contra Nominatim, los dos
 * casos: con el nombre del lugar adelante, 0 resultados; sin él, 1.
 *
 * Por el número y no por "lo que va después de la primera coma": en
 * "Av. Dorrego 3200, Palermo" lo que va después es el barrio, y quedarse
 * con eso perdería la calle.
 */
export function tramoConPintaDeDireccion(consulta: string): string {
  const tramos = consulta
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  if (tramos.length < 2) return consulta.trim();
  return tramos.find((tramo) => /\d/.test(tramo)) ?? tramos[tramos.length - 1]!;
}

function componer(partes: Array<string | undefined>): string {
  return partes
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p))
    .join(', ');
}

async function consultarNominatim(consulta: string): Promise<FilaNominatim[] | null> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', consulta);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('countrycodes', 'ar');
  url.searchParams.set('limit', '5');

  const sitio = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  try {
    // Nominatim exige un User-Agent que identifique la aplicación — el
    // genérico de fetch/undici no cumple su política de uso.
    const respuesta = await fetch(url, {
      headers: { 'User-Agent': `InvictaApp/1.0 (${sitio})` },
    });
    if (!respuesta.ok) return null;
    return (await respuesta.json()) as FilaNominatim[];
  } catch {
    return null;
  }
}

const aDireccion = (fila: FilaNominatim): DireccionEncontrada => ({
  direccion: fila.display_name,
  latitud: Number(fila.lat),
  longitud: Number(fila.lon),
});

/**
 * Autocompletar de dirección al crear un torneo (D-52), vía Nominatim
 * (OpenStreetMap) — reemplaza a Google Places, sin presupuesto para Maps.
 *
 * **Dos pasadas, porque una no alcanzaba.** Reportado en vivo: "el
 * buscador nunca encuentra la ubicación". Probado contra Nominatim, lo
 * que falla no es Nominatim —encuentra calles argentinas bien— sino la
 * consulta que le mandábamos:
 *
 * 1. Tal cual se escribió, con la ciudad del formulario pegada al final.
 *    La ciudad es lo que desambigua: "Pellegrini 1500" existe en media
 *    Argentina.
 * 2. Si eso no trae nada y el texto tiene comas, otra vez con el tramo
 *    que tiene pinta de dirección. "Complejo Palermo, Av. Dorrego 3200"
 *    da cero; "Av. Dorrego 3200, Buenos Aires" da uno.
 *
 * La segunda pasada sólo sale si queda crédito del límite: antes que
 * incumplir la política de Nominatim, se devuelve lo de la primera.
 *
 * **Nunca tira.** La dirección es opcional y no bloquea crear el torneo;
 * lo que sí hace ahora es decir *por qué* no hay resultados, para que la
 * pantalla no llame "no existe" a "estoy ocupado".
 */
export async function buscarDirecciones(
  consulta: string,
  opciones: { ciudad?: string } = {},
): Promise<ResultadoDeBusqueda> {
  if (!(await verificarLimite('nominatim-busqueda', LIMITE_BUSQUEDA))) {
    return { resultados: [], motivo: 'ocupado' };
  }

  const primera = await consultarNominatim(componer([consulta, opciones.ciudad]));
  if (primera === null) return { resultados: [], motivo: 'falla' };
  if (primera.length > 0) return { resultados: primera.map(aDireccion), motivo: 'ok' };

  const tramo = tramoConPintaDeDireccion(consulta);
  if (tramo === consulta.trim()) return { resultados: [], motivo: 'sin_resultados' };

  // Sin crédito para la segunda pasada: no se insiste contra Nominatim.
  // Lo honesto es "no encontré", no "estoy ocupado": la primera sí salió.
  if (!(await verificarLimite('nominatim-busqueda', LIMITE_BUSQUEDA))) {
    return { resultados: [], motivo: 'sin_resultados' };
  }

  const segunda = await consultarNominatim(componer([tramo, opciones.ciudad]));
  if (segunda === null) return { resultados: [], motivo: 'falla' };
  return {
    resultados: segunda.map(aDireccion),
    motivo: segunda.length > 0 ? 'ok' : 'sin_resultados',
  };
}

/**
 * La dirección de un punto del mapa (geocodificación inversa).
 *
 * Es la otra mitad de marcar en el mapa: el organizador pone el pin
 * donde está la cancha —que es justamente la que el buscador no
 * encuentra— y esto devuelve la calle más cercana, para que el torneo
 * no quede publicado con un punto y ningún texto. Sugerencia, no
 * imposición: quien marcó puede escribir encima.
 *
 * Mismo límite global y misma política que la búsqueda. Si no hay
 * crédito o Nominatim no contesta, devuelve `null` y el pin vale igual:
 * las coordenadas ya se guardaron.
 */
export async function direccionDeCoordenadas(
  latitud: number,
  longitud: number,
): Promise<string | null> {
  if (!(await verificarLimite('nominatim-busqueda', LIMITE_BUSQUEDA))) return null;

  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.searchParams.set('lat', String(latitud));
  url.searchParams.set('lon', String(longitud));
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('zoom', '18');

  const sitio = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  try {
    const respuesta = await fetch(url, {
      headers: { 'User-Agent': `InvictaApp/1.0 (${sitio})` },
    });
    if (!respuesta.ok) return null;
    const cuerpo = (await respuesta.json()) as { display_name?: string };
    return cuerpo.display_name ?? null;
  } catch {
    return null;
  }
}
