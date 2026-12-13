import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buscarDirecciones, tramoConPintaDeDireccion } from './geocodificacion';
import { reiniciarLimitesDeFrecuencia } from './limiteFrecuencia';

beforeEach(() => reiniciarLimitesDeFrecuencia());
afterEach(() => vi.unstubAllGlobals());

const FILA = {
  display_name: 'Cancha 3, Parque Sarmiento, Rosario, Argentina',
  lat: '-32.9468',
  lon: '-60.6393',
};

/** Devuelve, en orden, lo que contesta cada llamada a Nominatim. */
function responderCon(...respuestas: Array<Array<typeof FILA> | 'error' | 'red'>) {
  let i = 0;
  // Con la firma puesta: sin parámetros, `mock.calls` se infiere como
  // tupla vacía y leer calls[n][0] no compila.
  const fetchMock = vi.fn(async (_url: string | URL, _init?: RequestInit) => {
    const respuesta = respuestas[Math.min(i++, respuestas.length - 1)]!;
    if (respuesta === 'red') throw new Error('network down');
    if (respuesta === 'error') return { ok: false } as Response;
    return { ok: true, json: async () => respuesta } as unknown as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const consultaDe = (fetchMock: ReturnType<typeof responderCon>, llamada: number) =>
  new URL(String(fetchMock.mock.calls[llamada]![0])).searchParams.get('q');

describe('tramoConPintaDeDireccion', () => {
  /**
   * El tramo con el número, no "lo que va después de la primera coma":
   * en "Av. Dorrego 3200, Palermo" lo de después es el barrio, y
   * quedarse con eso perdería la calle.
   */
  it.each([
    ['Complejo Palermo, Av. Dorrego 3200', 'Av. Dorrego 3200'],
    ['Cancha El Potrero, Pellegrini 1500', 'Pellegrini 1500'],
    ['Av. Dorrego 3200, Palermo', 'Av. Dorrego 3200'],
    ['Club Atlético River Plate', 'Club Atlético River Plate'],
    ['Polideportivo, Barrio Norte', 'Barrio Norte'],
  ])('de %s se queda con %s', (entrada, esperado) => {
    expect(tramoConPintaDeDireccion(entrada)).toBe(esperado);
  });
});

describe('buscarDirecciones', () => {
  it('mapea los resultados de Nominatim a direccion/latitud/longitud', async () => {
    const fetchMock = responderCon([FILA]);

    const { resultados, motivo } = await buscarDirecciones('Parque Sarmiento');

    expect(motivo).toBe('ok');
    expect(resultados).toEqual([
      {
        direccion: 'Cancha 3, Parque Sarmiento, Rosario, Argentina',
        latitud: -32.9468,
        longitud: -60.6393,
      },
    ]);
    const [url, opciones] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain('nominatim.openstreetmap.org/search');
    expect(String(url)).toContain('countrycodes=ar');
    expect((opciones as RequestInit).headers).toMatchObject({
      'User-Agent': expect.stringContaining('InvictaApp'),
    });
  });

  /**
   * La ciudad es lo que desambigua: "Pellegrini 1500" existe en media
   * Argentina. El formulario ya la tiene elegida arriba.
   */
  it('le pega la ciudad del formulario a la consulta', async () => {
    const fetchMock = responderCon([FILA]);
    await buscarDirecciones('Pellegrini 1500', { ciudad: 'Rosario, Santa Fe' });
    expect(consultaDe(fetchMock, 0)).toBe('Pellegrini 1500, Rosario, Santa Fe');
  });

  it('sin ciudad elegida, no deja una coma suelta al final', async () => {
    const fetchMock = responderCon([FILA]);
    await buscarDirecciones('Pellegrini 1500');
    expect(consultaDe(fetchMock, 0)).toBe('Pellegrini 1500');
  });

  /**
   * El caso que motivó todo esto, medido contra Nominatim: con el
   * nombre de la cancha adelante devuelve cero; sin él, uno.
   */
  it('si el nombre del lugar la tapa, reintenta con el tramo de la dirección', async () => {
    const fetchMock = responderCon([], [FILA]);

    const { resultados, motivo } = await buscarDirecciones('Complejo Palermo, Av. Dorrego 3200', {
      ciudad: 'Buenos Aires',
    });

    expect(motivo).toBe('ok');
    expect(resultados).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(consultaDe(fetchMock, 0)).toBe('Complejo Palermo, Av. Dorrego 3200, Buenos Aires');
    expect(consultaDe(fetchMock, 1)).toBe('Av. Dorrego 3200, Buenos Aires');
  });

  it('sin comas no hay segundo intento: no habría nada distinto que preguntar', async () => {
    const fetchMock = responderCon([]);
    const { motivo } = await buscarDirecciones('Parque Sarmiento');
    expect(motivo).toBe('sin_resultados');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('las dos pasadas vacías son "sin resultados", no una falla', async () => {
    responderCon([], []);
    const { motivo } = await buscarDirecciones('Complejo Palermo, Av. Dorrego 3200');
    expect(motivo).toBe('sin_resultados');
  });

  it.each([
    ['responde con error HTTP', 'error' as const],
    ['el fetch falla (red)', 'red' as const],
  ])('si Nominatim %s, el motivo es "falla" y no tira', async (_caso, respuesta) => {
    responderCon(respuesta);
    await expect(buscarDirecciones('lo que sea')).resolves.toEqual({
      resultados: [],
      motivo: 'falla',
    });
  });

  /**
   * "Ocupado" no es "no existe esa dirección". Es la distinción que
   * faltaba: el límite es de toda la aplicación —la política de
   * Nominatim pide como mucho un pedido por segundo—, así que pasa
   * seguido y es pasajero.
   */
  it('pasado el límite de toda la app, el motivo es "ocupado" y no llama a Nominatim', async () => {
    const fetchMock = responderCon([FILA]);

    await buscarDirecciones('a');
    await buscarDirecciones('b');
    const { resultados, motivo } = await buscarDirecciones('c');

    expect(motivo).toBe('ocupado');
    expect(resultados).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  /**
   * Antes que incumplir la política de Nominatim se devuelve lo que hay.
   * Y se dice "no encontré", no "ocupado": la primera pasada sí salió.
   */
  it('sin crédito para la segunda pasada, no insiste contra Nominatim', async () => {
    const fetchMock = responderCon([]);

    // La primera búsqueda gasta un crédito; la segunda gasta el otro en
    // su primera pasada y ya no le queda para reintentar.
    await buscarDirecciones('algo sin coma');
    const { motivo } = await buscarDirecciones('Complejo Palermo, Av. Dorrego 3200');

    expect(motivo).toBe('sin_resultados');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
