import { z } from 'zod';
import type { Servicio } from '@/lib/servicio';
import { obtenerPool } from '@/db/cliente';
import { crearError } from '@/lib/errores';
import { validarEntrada } from '@/lib/validacion';
import { decodificarCursor, paginar } from '@/lib/paginacion';
import { TIPOS_NOTIFICACION, esAccionable, type TipoNotificacion } from './tipos';
import { textoDelAviso, type TipoDeHito } from '@/lib/hitos';

/**
 * UC-46 — El centro de notificaciones del MVP muestra solo el
 * subconjunto accionable (`07`, D11): lo informativo se consulta desde
 * el feed de actividad (T32), no desde acá.
 */

/**
 * Los logros (`milestone_reached`) son informativos —van solo dentro del
 * producto (D-53)— pero se muestran acá igual: son de la persona, no de
 * algo que sigue, y el feed de actividad no es suyo.
 */
const TIPOS_DEL_CENTRO = [
  ...TIPOS_NOTIFICACION.filter(esAccionable),
  'milestone_reached',
] as TipoNotificacion[];
const TAMANO_PAGINA_DEFECTO = 20;

const esquemaEntrada = z.object({
  cursor: z.string().optional(),
  tamanoPagina: z.number().int().positive().max(50).optional(),
});
export type ListarNotificacionesInput = z.infer<typeof esquemaEntrada>;

export interface NotificacionListada {
  id: string;
  tipo: TipoNotificacion;
  entidadOrigenTipo: string | null;
  entidadOrigenId: string | null;
  canal: 'in_app' | 'email';
  estado: 'pending' | 'delivered' | 'read';
  fechaGeneracion: string;
  /**
   * El torneo del partido, cuando el aviso nace de uno. La fila de
   * `notificacion` guarda sólo la entidad de origen, y la pantalla del
   * partido cuelga del torneo: sin esto, los cuatro tipos de origen
   * `partido` no tendrían a dónde llevar.
   */
  torneoId: string | null;
  /** El texto propio del aviso, cuando el tipo solo no alcanza: "Llegaste a 10 goles". */
  detalle: string | null;
  /** De quién es el logro, para llevar a su ficha. `null` si el hito ya no existe. */
  hitoDueno: { tipo: 'perfil' | 'equipo'; id: string } | null;
}

interface FilaNotificacion {
  id: string;
  tipo: TipoNotificacion;
  entidad_origen_tipo: string | null;
  entidad_origen_id: string | null;
  canal: 'in_app' | 'email';
  estado: 'pending' | 'delivered' | 'read';
  fecha_generacion: Date;
  torneo_id: string | null;
  hito_tipo: TipoDeHito | null;
  hito_perfil_id: string | null;
  hito_equipo_id: string | null;
  hito_equipo_nombre: string | null;
}

export const listarNotificaciones: Servicio<
  ListarNotificacionesInput,
  { notificaciones: NotificacionListada[]; cursorSiguiente: string | null }
> = async (input, contexto) => {
  if (!contexto.usuarioId) throw crearError('NO_AUTENTICADO');
  const datos = validarEntrada(esquemaEntrada, input);
  const tamanoPagina = datos.tamanoPagina ?? TAMANO_PAGINA_DEFECTO;

  const valores: unknown[] = [contexto.usuarioId, TIPOS_DEL_CENTRO];
  let condicionCursor = '';
  if (datos.cursor) {
    const [fecha, id] = decodificarCursor(datos.cursor);
    valores.push(fecha, id);
    condicionCursor = `AND (n.fecha_generacion > $${valores.length - 1}
      OR (n.fecha_generacion = $${valores.length - 1} AND n.id > $${valores.length}))`;
  }
  valores.push(tamanoPagina + 1);

  const pool = obtenerPool();
  const { rows } = await pool.query<FilaNotificacion>(
    `SELECT n.id, n.tipo, n.entidad_origen_tipo, n.entidad_origen_id, n.canal, n.estado,
            n.fecha_generacion, pa.torneo_id,
            h.tipo AS hito_tipo, h.perfil_id AS hito_perfil_id, h.equipo_id AS hito_equipo_id,
            eh.nombre AS hito_equipo_nombre
     FROM notificacion n
     LEFT JOIN partido pa
       ON n.entidad_origen_tipo = 'partido' AND pa.id = n.entidad_origen_id
     LEFT JOIN hito h
       ON n.entidad_origen_tipo = 'hito' AND h.id = n.entidad_origen_id
     LEFT JOIN equipo eh ON eh.id = h.equipo_id
     WHERE n.usuario_id = $1 AND n.canal = 'in_app' AND n.tipo = ANY($2) ${condicionCursor}
     ORDER BY n.fecha_generacion ASC, n.id ASC
     LIMIT $${valores.length}`,
    valores,
  );

  const { pagina, cursorSiguiente } = paginar(rows, {
    tamanoPagina,
    obtenerClave: (fila) => [fila.fecha_generacion.toISOString(), fila.id],
  });

  return {
    notificaciones: pagina.map((fila) => ({
      id: fila.id,
      tipo: fila.tipo,
      entidadOrigenTipo: fila.entidad_origen_tipo,
      entidadOrigenId: fila.entidad_origen_id,
      canal: fila.canal,
      estado: fila.estado,
      fechaGeneracion: fila.fecha_generacion.toISOString(),
      torneoId: fila.torneo_id,
      detalle: fila.hito_tipo ? textoDelAviso(fila.hito_tipo, fila.hito_equipo_nombre) : null,
      hitoDueno: fila.hito_perfil_id
        ? { tipo: 'perfil' as const, id: fila.hito_perfil_id }
        : fila.hito_equipo_id
          ? { tipo: 'equipo' as const, id: fila.hito_equipo_id }
          : null,
    })),
    cursorSiguiente,
  };
};
