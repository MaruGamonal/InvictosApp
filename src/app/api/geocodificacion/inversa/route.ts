import type { NextRequest } from 'next/server';
import { comoRespuestaHttp } from '@/lib/respuesta';
import { crearError } from '@/lib/errores';
import { direccionDeCoordenadas } from '@/lib/geocodificacion';

/**
 * UC-16 — Qué dirección hay en el punto que el organizador marcó en el
 * mapa. Ruta pública, sin sesión, como la búsqueda.
 *
 * Devuelve `{ direccion: null }` cuando no se pudo averiguar: el pin ya
 * vale por sí mismo y nada de esto bloquea crear el torneo (D-52).
 */
export async function GET(request: NextRequest) {
  return comoRespuestaHttp(async () => {
    const { searchParams } = new URL(request.url);
    const latitud = Number(searchParams.get('lat'));
    const longitud = Number(searchParams.get('lon'));
    if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) {
      throw crearError('DATOS_INVALIDOS', [
        { campo: 'lat', problema: 'Faltan las coordenadas del punto.' },
      ]);
    }
    return { direccion: await direccionDeCoordenadas(latitud, longitud) };
  });
}
