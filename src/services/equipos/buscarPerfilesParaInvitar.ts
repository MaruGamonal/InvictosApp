import { z } from 'zod';
import type { Servicio } from '@/lib/servicio';
import { obtenerPool } from '@/db/cliente';
import { crearError } from '@/lib/errores';
import { validarEntrada } from '@/lib/validacion';
import { verificarPermisoEquipo } from '@/lib/permisos';
import { verificarLimite } from '@/lib/limiteFrecuencia';

/**
 * Buscar a alguien que ya tiene perfil, para sumarlo al plantel sin
 * crearle uno nuevo.
 *
 * **El daño que evita ya estaba hecho.** `invitarIntegrante` sólo sabía
 * crear: sin buscador, cada invitación por nombre levanta un perfil
 * `unclaimed` nuevo, y la misma persona termina con dos. Eso no se nota
 * el domingo — se nota un año después, con el historial partido en dos
 * y ninguna forma simple de volver a unirlo. El aviso de nombre
 * parecido (D-98b) era el único indicio, y es un aviso: no impide nada.
 *
 * **Qué se muestra, y por qué no hace falta decidirlo de nuevo.** Un
 * perfil `restricted` oculta el perfil, nunca la participación (`02`,
 * UC-04): el nombre y los equipos son públicos siempre; la ciudad, la
 * foto y la posición no. Así que la lista nombra a la persona y los
 * equipos donde juega —que además es el mejor dato para distinguir dos
 * homónimos: "Lucía Martínez (Las Pumas)" dice más que una ciudad— y
 * agrega la ciudad sólo si el perfil es público.
 *
 * A diferencia del buscador de administradores, acá no hay correo que
 * tapar: un perfil puede no tener cuenta, y es justamente el caso que
 * más importa encontrar.
 *
 * Quien ya está en este plantel —o tiene una invitación sin responder—
 * no aparece: invitarlo de nuevo no hace nada.
 */

const LARGO_MINIMO = 3;
const TOPE_RESULTADOS = 10;
const LIMITE_BUSQUEDAS = { maximoIntentos: 60, ventanaMs: 15 * 60 * 1000 };

const esquemaEntrada = z.object({
  equipoId: z.string().uuid(),
  texto: z.string().trim().min(LARGO_MINIMO),
});
export type BuscarPerfilesParaInvitarInput = z.infer<typeof esquemaEntrada>;

export interface PerfilEncontrado {
  perfilId: string;
  nombreVisible: string;
  /** Equipos donde juega y, si el perfil es público, su ciudad. */
  detalle: string | null;
}

export const buscarPerfilesParaInvitar: Servicio<
  BuscarPerfilesParaInvitarInput,
  { perfiles: PerfilEncontrado[] }
> = async (input, contexto) => {
  if (!contexto.usuarioId) throw crearError('NO_AUTENTICADO');
  const datos = validarEntrada(esquemaEntrada, input);

  const pool = obtenerPool();
  const { rows: perfilRows } = await pool.query<{ id: string }>(
    'SELECT id FROM perfil_deportivo WHERE usuario_id = $1',
    [contexto.usuarioId],
  );
  const perfilPropioId = perfilRows[0]?.id ?? null;
  await verificarPermisoEquipo(contexto, perfilPropioId, datos.equipoId, 'gestionar_plantel');

  if (!(await verificarLimite(`buscar-perfiles:${contexto.usuarioId}`, LIMITE_BUSQUEDAS))) {
    throw crearError('DATOS_INVALIDOS', [
      { campo: 'texto', problema: 'Demasiadas búsquedas. Probá de nuevo más tarde.' },
    ]);
  }

  const { rows } = await pool.query<{
    id: string;
    nombre_visible: string;
    visibilidad: 'public' | 'restricted';
    ciudad_nombre: string | null;
    equipos: string | null;
  }>(
    `SELECT p.id, p.nombre_visible, p.visibilidad, c.nombre AS ciudad_nombre,
            (SELECT string_agg(e.nombre, ', ' ORDER BY e.nombre)
               FROM integrante_equipo ie
               JOIN equipo e ON e.id = ie.equipo_id
              WHERE ie.perfil_id = p.id
                AND ie.estado_vinculo = 'active'
                AND e.estado = 'active') AS equipos
       FROM perfil_deportivo p
       LEFT JOIN ciudad c ON c.id = p.ciudad_id
      WHERE p.nombre_visible ILIKE $2
        AND NOT EXISTS (
          SELECT 1 FROM integrante_equipo ie
           WHERE ie.perfil_id = p.id
             AND ie.equipo_id = $1
             AND ie.estado_vinculo IN ('active', 'invited')
        )
      ORDER BY p.nombre_visible ASC, p.id ASC
      LIMIT ${TOPE_RESULTADOS}`,
    [datos.equipoId, `%${datos.texto}%`],
  );

  return {
    perfiles: rows.map((fila) => {
      // La ciudad sólo si el perfil es público; los equipos, siempre.
      const partes = [
        fila.equipos,
        fila.visibilidad === 'public' ? fila.ciudad_nombre : null,
      ].filter((parte): parte is string => Boolean(parte));
      return {
        perfilId: fila.id,
        nombreVisible: fila.nombre_visible,
        detalle: partes.length > 0 ? partes.join(' · ') : null,
      };
    }),
  };
};
