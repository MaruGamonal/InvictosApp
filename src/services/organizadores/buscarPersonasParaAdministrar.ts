import { z } from 'zod';
import type { Servicio } from '@/lib/servicio';
import { obtenerPool } from '@/db/cliente';
import { crearError } from '@/lib/errores';
import { validarEntrada } from '@/lib/validacion';
import { verificarPermisoOrganizacion } from '@/lib/permisos';
import { verificarLimite } from '@/lib/limiteFrecuencia';
import { enmascararEmail } from '@/lib/enmascararEmail';

/**
 * Buscar una persona que ya tiene cuenta, para sumarla como
 * administradora sin saberse su correo de memoria.
 *
 * **Por qué existe.** Invitar pedía escribir el correo exacto a ciegas:
 * si se erraba una letra, en vez de un error se creaba una cuenta nueva
 * en `invited` a una dirección que no es de nadie, y la invitación se
 * perdía sin que se notara. El formulario de integrantes tiene el mismo
 * hueco y ya dejó su marca —perfiles duplicados por la misma persona
 * (D-98b)—; esto resuelve primero el caso de los administradores.
 *
 * **Esto crea algo que no existía: una lista de las cuentas que hay.**
 * De ahí las cuatro restricciones, que no son adorno:
 *
 * 1. **Sólo quien ya puede nombrar administradores.** Es el mismo
 *    permiso que la acción que habilita (`gestionar_administradores`,
 *    D-64, sólo el Titular): buscar no puede estar más abierto que
 *    hacer.
 * 2. **El correo va tapado** (`enmascararEmail`). Alcanza para
 *    reconocer a quien ya conocés y no para escribirle a un
 *    desconocido.
 * 3. **La invitación va después por `usuarioId`, nunca por el correo.**
 *    Es lo que hace que tapar sirva: si la respuesta trajera la
 *    dirección real para que el navegador la devuelva, el correo
 *    viajaría igual y taparlo en pantalla sería decoración.
 * 4. **Con límite de frecuencia y un mínimo de letras.** Sin eso, dos
 *    letras por vez recorren el padrón entero.
 *
 * Quien ya está en el equipo de trabajo no aparece: invitarlo de nuevo
 * no hace nada, y verlo en la lista invita a intentarlo.
 */

const LARGO_MINIMO = 3;
const TOPE_RESULTADOS = 10;
const LIMITE_BUSQUEDAS = { maximoIntentos: 60, ventanaMs: 15 * 60 * 1000 };

const esquemaEntrada = z.object({
  organizacionId: z.string().uuid(),
  texto: z.string().trim().min(LARGO_MINIMO),
});
export type BuscarPersonasParaAdministrarInput = z.infer<typeof esquemaEntrada>;

export interface PersonaEncontrada {
  usuarioId: string;
  nombreCompleto: string;
  /** Tapado a propósito: ver `enmascararEmail`. */
  emailEnmascarado: string;
}

export const buscarPersonasParaAdministrar: Servicio<
  BuscarPersonasParaAdministrarInput,
  { personas: PersonaEncontrada[] }
> = async (input, contexto) => {
  const datos = validarEntrada(esquemaEntrada, input);
  await verificarPermisoOrganizacion(contexto, datos.organizacionId, 'gestionar_administradores');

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
          SELECT 1 FROM miembro_organizacion m
           WHERE m.usuario_id = u.id AND m.organizacion_id = $1
        )
      ORDER BY u.nombre_completo ASC, u.id ASC
      LIMIT ${TOPE_RESULTADOS}`,
    [datos.organizacionId, `%${datos.texto}%`, datos.texto],
  );

  return {
    personas: rows.map((fila) => ({
      usuarioId: fila.id,
      nombreCompleto: fila.nombre_completo,
      emailEnmascarado: enmascararEmail(fila.email),
    })),
  };
};
