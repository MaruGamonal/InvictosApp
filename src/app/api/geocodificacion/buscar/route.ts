import type { NextRequest } from 'next/server';
import { comoRespuestaHttp } from '@/lib/respuesta';
import { buscarDirecciones } from '@/lib/geocodificacion';

/**
 * UC-16 — Autocompletar de dirección al crear/editar un torneo. Ruta
 * pública, sin sesión.
 *
 * `ciudad` la manda el formulario, que ya la tiene elegida arriba: es lo
 * que desambigua "Pellegrini 1500", que existe en media Argentina.
 *
 * Devuelve también `motivo`: sin él, "no hay resultados", "estoy
 * ocupado" y "Nominatim no contestó" llegaban iguales a la pantalla.
 */
export async function GET(request: NextRequest) {
  return comoRespuestaHttp(async () => {
    const { searchParams } = new URL(request.url);
    const consulta = searchParams.get('q')?.trim() ?? '';
    const ciudad = searchParams.get('ciudad')?.trim() || undefined;
    if (consulta.length < 3) return { resultados: [], motivo: 'sin_resultados' as const };
    return buscarDirecciones(consulta, { ciudad });
  });
}
