import type { NextRequest } from 'next/server';
import { comoRespuestaHttp } from '@/lib/respuesta';
import { construirContexto } from '@/lib/contexto';
import { crearError } from '@/lib/errores';
import { buscarPersonasParaAdministrar } from '@/services/organizadores/buscarPersonasParaAdministrar';

/**
 * Buscar a quién sumar como administrador. Sólo el Titular, y el
 * servicio devuelve el correo tapado: ver
 * `buscarPersonasParaAdministrar`.
 *
 * Es `GET` porque sólo lee, pero el texto buscado viaja en la URL y las
 * URL quedan en registros. No es un problema acá —son apellidos, no
 * credenciales— y a cambio el navegador puede cancelar el pedido
 * anterior cuando se sigue tecleando.
 */
export async function GET(request: NextRequest) {
  return comoRespuestaHttp(async () => {
    const { searchParams } = new URL(request.url);
    const organizacionId = searchParams.get('organizacionId');
    const texto = searchParams.get('texto');
    if (!organizacionId || !texto) {
      throw crearError('DATOS_INVALIDOS', [
        { campo: 'texto', problema: 'Faltan parámetros de la búsqueda.' },
      ]);
    }
    const contexto = await construirContexto();
    return buscarPersonasParaAdministrar({ organizacionId, texto }, contexto);
  });
}
