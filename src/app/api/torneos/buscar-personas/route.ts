import type { NextRequest } from 'next/server';
import { comoRespuestaHttp } from '@/lib/respuesta';
import { construirContexto } from '@/lib/contexto';
import { crearError } from '@/lib/errores';
import { buscarPersonasParaColaborar } from '@/services/organizadores/buscarPersonasParaColaborar';

/**
 * Buscar a quién asignar como colaborador de este torneo. Sólo quien ya
 * puede asignarlos, y el servicio devuelve el correo tapado: ver
 * `buscarPersonasParaColaborar`.
 *
 * `GET` por lo mismo que la de administradores: sólo lee, y así el
 * navegador puede cancelar el pedido anterior mientras se sigue
 * tecleando.
 */
export async function GET(request: NextRequest) {
  return comoRespuestaHttp(async () => {
    const { searchParams } = new URL(request.url);
    const torneoId = searchParams.get('torneoId');
    const texto = searchParams.get('texto');
    if (!torneoId || !texto) {
      throw crearError('DATOS_INVALIDOS', [
        { campo: 'texto', problema: 'Faltan parámetros de la búsqueda.' },
      ]);
    }
    const contexto = await construirContexto();
    return buscarPersonasParaColaborar({ torneoId, texto }, contexto);
  });
}
