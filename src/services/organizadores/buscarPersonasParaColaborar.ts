import { z } from 'zod';
import type { Servicio } from '@/lib/servicio';
import { obtenerPool } from '@/db/cliente';
import { crearError } from '@/lib/errores';
import { validarEntrada } from '@/lib/validacion';
import { verificarPermisoTorneo } from '@/lib/permisos';
import { verificarLimite } from '@/lib/limiteFrecuencia';
import { enmascararEmail } from '@/lib/enmascararEmail';
import type { PersonaEncontrada } from './buscarPersonasParaAdministrar';

/**
 * Buscar a quién asignar como colaborador de un torneo —el planillero o
 * árbitro que carga la fecha— sin saberse su correo de memoria.
 *
 * Tercera copia del mismo buscador, después de administradores y
 * plantel, y por el mismo hueco: asignar pedía escribir el correo exacto
 * a ciegas, y errarle una letra no da error — crea una cuenta nueva en
 * `invited` a una dirección que no es de nadie, y la asignación se
 * pierde sin que nadie se entere. Con un árbitro, eso se descubre el
 * día del partido.
 *
 * Las cuatro restricciones son las de `buscarPersonasParaAdministrar`,
 * que explica por qué están; acá sólo cambia de quién es el permiso y a
 * quién se saca de la lista:
 *
 * 1. **Sólo quien ya puede asignar colaboradores** — el mismo permiso
 *    que la acción que habilita (`asignar_colaboradores`: titular o
 *    administrador de la organización, nunca otro colaborador).
 * 2. El correo va tapado.
 * 3. La asignación va después por `usuarioId`, nunca por el correo.
 * 4. Con límite de frecuencia y un mínimo de letras.
 *
 * **Quiénes no aparecen.** Los colaboradores activos de este torneo
 * —son los que ya están en la lista de arriba, y asignarlos de nuevo no
 * hace nada— y el titular y los administradores de la organización, que
 * ya pueden cargar resultados de todos sus torneos: asignarlos sería un
 * gesto sin efecto. Quien fue quitado sí vuelve a aparecer, porque
 * `asignarColaborador` reactiva ese vínculo.
 */

const LARGO_MINIMO = 3;
const TOPE_RESULTADOS = 10;
const LIMITE_BUSQUEDAS = { maximoIntentos: 60, ventanaMs: 15 * 60 * 1000 };

const esquemaEntrada = z.object({
  torneoId: z.string().uuid(),
  texto: z.string().trim().min(LARGO_MINIMO),
});
export type BuscarPersonasParaColaborarInput = z.infer<typeof esquemaEntrada>;

export const buscarPersonasParaColaborar: Servicio<
  BuscarPersonasParaColaborarInput,
  { personas: PersonaEncontrada[] }
> = async (input, contexto) => {
  const datos = validarEntrada(esquemaEntrada, input);
  await verificarPermisoTorneo(contexto, datos.torneoId, 'asignar_colaboradores');

  if (!(await verificarLimite(`buscar-personas:${contexto.usuarioId}`, LIMITE_BUSQUEDAS))) {
    throw crearError('DATOS_INVALIDOS', [
      { campo: 'texto', problema: 'Demasiadas búsquedas. Probá de nuevo más tarde.' },
    ]);
  }

  const pool = obtenerPool();
  const { rows } = await pool.query<{ id: string; nombre_completo: string; email: string }>(
    `SELECT u.id, u.nombre_completo, u.email
       FROM usuario u
      WHERE u.estado <> 'inactive'
        AND (u.nombre_completo ILIKE $2 OR lower(u.email) = lower($3))
        AND NOT EXISTS (
          SELECT 1 FROM colaborador_torneo ct
           WHERE ct.usuario_id = u.id AND ct.torneo_id = $1 AND ct.estado = 'active'
        )
        AND NOT EXISTS (
          SELECT 1 FROM miembro_organizacion m
            JOIN torneo t ON t.organizacion_id = m.organizacion_id
           WHERE m.usuario_id = u.id AND t.id = $1
        )
      ORDER BY u.nombre_completo ASC, u.id ASC
      LIMIT ${TOPE_RESULTADOS}`,
    [datos.torneoId, `%${datos.texto}%`, datos.texto],
  );

  return {
    personas: rows.map((fila) => ({
      usuarioId: fila.id,
      nombreCompleto: fila.nombre_completo,
      emailEnmascarado: enmascararEmail(fila.email),
    })),
  };
};
