import type { NextRequest } from 'next/server';
import { comoRespuestaHttp } from '@/lib/respuesta';
import { construirContexto } from '@/lib/contexto';
import { crearError } from '@/lib/errores';
import { buscarPerfilesParaInvitar } from '@/services/equipos/buscarPerfilesParaInvitar';

/**
 * Buscar a quién sumar al plantel. Sólo quien puede gestionarlo, y el
 * servicio respeta la visibilidad de cada perfil: ver
 * `buscarPerfilesParaInvitar`.
 */
export async function GET(request: NextRequest) {
  return comoRespuestaHttp(async () => {
    const { searchParams } = new URL(request.url);
    const equipoId = searchParams.get('equipoId');
    const texto = searchParams.get('texto');
    if (!equipoId || !texto) {
      throw crearError('DATOS_INVALIDOS', [
        { campo: 'texto', problema: 'Faltan parámetros de la búsqueda.' },
      ]);
    }
    const contexto = await construirContexto();
    return buscarPerfilesParaInvitar({ equipoId, texto }, contexto);
  });
}
