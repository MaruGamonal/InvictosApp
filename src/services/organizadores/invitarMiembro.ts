import { z } from 'zod';
import type { Servicio } from '@/lib/servicio';
import { obtenerPool } from '@/db/cliente';
import { crearError } from '@/lib/errores';
import { validarEntrada } from '@/lib/validacion';
import { verificarPermisoOrganizacion } from '@/lib/permisos';
import { obtenerClienteAdmin } from '@/lib/supabase/admin';

/**
 * UC-07 — Sumar a alguien al equipo de trabajo de la organización, como
 * Administrador. El rol de Titular no se asigna por esta vía (`02`,
 * UC-07, UC-09) y solo lo puede hacer el propio Titular (`06`, D-64):
 * un Administrador que invita a otro queda en `ADMIN_NO_PUEDE_GESTIONAR_ADMINS`.
 *
 * Si la persona no tiene cuenta, se la crea en `invited` (`04`, 3.1) vía
 * la API de administración de Supabase, que le envía el enlace de
 * acceso — a diferencia de UC-01, acá el titular ya identificó a una
 * persona real, así que el vínculo se crea de inmediato, sin esperar a
 * que confirme.
 *
 * Idempotente (`10`, 2.6): invitar dos veces no duplica el vínculo. Si
 * la persona sigue `invited` (no confirmó todavía), se le reenvía el
 * acceso — es el mecanismo natural para "no me llegó el correo".
 *
 * **Dos formas de decir a quién.** Por `email`, como siempre, que es la
 * única que sirve para alguien que todavía no tiene cuenta. O por
 * `usuarioId`, que es lo que devuelve
 * `buscarPersonasParaAdministrar`: ahí la persona ya existe y quien
 * invita la eligió de una lista, sin haber visto su correo entero. Esa
 * segunda forma es la que hace que tapar el correo en el buscador
 * signifique algo — si para invitar hubiera que mandar la dirección,
 * el navegador tendría que haberla recibido.
 */

const URL_DEL_SITIO = () => process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

const esquemaEntrada = z
  .object({
    organizacionId: z.string().uuid(),
    email: z.string().trim().email().optional(),
    usuarioId: z.string().uuid().optional(),
    nombreCompleto: z.string().trim().min(1).optional(),
  })
  .refine((d) => Boolean(d.email) !== Boolean(d.usuarioId), {
    message: 'Hay que indicar un correo o una persona ya existente, no los dos ni ninguno.',
  });
export type InvitarMiembroInput = z.infer<typeof esquemaEntrada>;

export interface InvitarMiembroResultado {
  usuarioId: string;
  rol: 'admin';
}

export const invitarMiembro: Servicio<InvitarMiembroInput, InvitarMiembroResultado> = async (
  input,
  contexto,
) => {
  const datos = validarEntrada(esquemaEntrada, input);
  await verificarPermisoOrganizacion(contexto, datos.organizacionId, 'gestionar_administradores');

  const pool = obtenerPool();

  // Elegida de la lista del buscador: la persona ya existe y acá no se
  // crea nada. El correo se lee de la base —nunca llegó al navegador—
  // y sólo se usa para reenviarle el acceso si todavía no entró.
  if (datos.usuarioId) {
    const { rows } = await pool.query<{ id: string; email: string; estado: string }>(
      'SELECT id, email, estado FROM usuario WHERE id = $1',
      [datos.usuarioId],
    );
    const persona = rows[0];
    if (!persona) throw crearError('NO_ENCONTRADO');

    if (persona.estado === 'invited') {
      const supabase = obtenerClienteAdmin();
      await supabase.auth.admin.inviteUserByEmail(persona.email, {
        redirectTo: `${URL_DEL_SITIO()}/auth/callback`,
      });
    }

    await pool.query(
      `INSERT INTO miembro_organizacion (usuario_id, organizacion_id, rol) VALUES ($1, $2, 'admin')
       ON CONFLICT (organizacion_id, usuario_id, rol) DO NOTHING`,
      [persona.id, datos.organizacionId],
    );
    return { usuarioId: persona.id, rol: 'admin' };
  }

  const email = datos.email!;
  const { rows: existente } = await pool.query<{ id: string; estado: string }>(
    'SELECT id, estado FROM usuario WHERE email = $1',
    [email],
  );

  let usuarioId: string;
  if (existente[0]) {
    usuarioId = existente[0].id;
    if (existente[0].estado === 'invited') {
      const supabase = obtenerClienteAdmin();
      await supabase.auth.admin.inviteUserByEmail(email, {
        redirectTo: `${URL_DEL_SITIO()}/auth/callback`,
      });
    }
  } else {
    if (!datos.nombreCompleto) {
      throw crearError('DATOS_INVALIDOS', [
        { campo: 'nombreCompleto', problema: 'Hace falta el nombre para invitar a alguien nuevo.' },
      ]);
    }

    const supabase = obtenerClienteAdmin();
    const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${URL_DEL_SITIO()}/auth/callback`,
      data: { nombre_visible: datos.nombreCompleto },
    });
    if (error || !data.user) {
      throw crearError('ERROR_INTERNO', { motivo: 'no se pudo enviar el enlace de acceso' });
    }

    usuarioId = data.user.id;
    await pool.query(
      `INSERT INTO usuario (id, email, nombre_completo, estado) VALUES ($1, $2, $3, 'invited')`,
      [usuarioId, email, datos.nombreCompleto],
    );
  }

  await pool.query(
    `INSERT INTO miembro_organizacion (usuario_id, organizacion_id, rol) VALUES ($1, $2, 'admin')
     ON CONFLICT (organizacion_id, usuario_id, rol) DO NOTHING`,
    [usuarioId, datos.organizacionId],
  );

  return { usuarioId, rol: 'admin' };
};
