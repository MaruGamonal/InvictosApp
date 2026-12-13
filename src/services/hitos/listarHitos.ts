import { z } from 'zod';
import type { Servicio } from '@/lib/servicio';
import { obtenerPool } from '@/db/cliente';
import { validarEntrada } from '@/lib/validacion';
import type { TipoDeHito } from '@/lib/hitos';

/**
 * Los hitos de una persona o de un equipo, para sus insignias (M3, M4).
 * Son públicos como los números del jugador: un hecho de la cancha no
 * se oculta con la visibilidad del perfil.
 *
 * Del más nuevo al más viejo. Cada uno trae lo necesario para llevar a
 * lo que lo dio: el partido (que cuelga del torneo) o el torneo.
 */

const esquemaEntrada = z.union([
  z.object({ perfilId: z.string().uuid() }),
  z.object({ equipoId: z.string().uuid() }),
]);
export type ListarHitosInput = z.infer<typeof esquemaEntrada>;

export interface HitoListado {
  id: string;
  tipo: TipoDeHito;
  fecha: string;
  partidoId: string | null;
  torneoId: string | null;
  torneoNombre: string | null;
}

export const listarHitos: Servicio<ListarHitosInput, HitoListado[]> = async (input) => {
  const datos = validarEntrada(esquemaEntrada, input);
  const [columna, id] =
    'perfilId' in datos ? ['perfil_id', datos.perfilId] : ['equipo_id', datos.equipoId];

  const { rows } = await obtenerPool().query<{
    id: string;
    tipo: TipoDeHito;
    fecha: Date;
    partido_id: string | null;
    torneo_id: string | null;
    torneo_nombre: string | null;
  }>(
    `SELECT h.id, h.tipo, h.fecha, h.partido_id, h.torneo_id, t.nombre AS torneo_nombre
     FROM hito h
     LEFT JOIN torneo t ON t.id = h.torneo_id
     WHERE h.${columna} = $1
     ORDER BY h.fecha DESC, h.id ASC`,
    [id],
  );

  return rows.map((f) => ({
    id: f.id,
    tipo: f.tipo,
    fecha: f.fecha.toISOString(),
    partidoId: f.partido_id,
    torneoId: f.torneo_id,
    torneoNombre: f.torneo_nombre,
  }));
};
