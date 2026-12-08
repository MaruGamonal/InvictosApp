import { z } from 'zod';
import type { Servicio } from '@/lib/servicio';
import { obtenerPool } from '@/db/cliente';
import { crearError } from '@/lib/errores';
import { validarEntrada } from '@/lib/validacion';
import { obtenerClienteAdmin } from '@/lib/supabase/admin';
import { verificarPermisoTorneo } from '@/lib/permisos';
import { asignarColaborador } from './asignarColaborador';

/**
 * UC-52 — Sumar a alguien como colaborador de este torneo, por email:
 * `asignarColaborador` ya resuelve el vínculo en sí, pero pide un
 * `usuarioId` — acá se resuelve por email primero, igual que
 * `invitarMiembro` (T8) resuelve el equipo de trabajo de la
 * organización: si la persona no tiene cuenta, se la crea `invited`
 * vía la API de administración de Supabase, que le manda el enlace de
 * acceso.
 */

const URL_DEL_SITIO = () => process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

/**
 * **Dos formas de decir a quién**, igual que `invitarMiembro`. Por
 * `usuarioId`, que es lo que devuelve `buscarPersonasParaColaborar` y
 * el camino normal: la persona ya tiene cuenta y acá no se crea nada.
 * Por `email`, para quien todavía no la tiene — el único caso en que
 * hace falta escribir la dirección, y el que hay que seguir
 * ofreciendo.
 *
 * Exactamente una de las dos: con las dos, o con ninguna, no hay forma
 * de saber cuál manda.
 */
const esquemaEntrada = z
  .object({
    torneoId: z.string().uuid(),
    email: z.string().trim().email().optional(),
    usuarioId: z.string().uuid().optional(),
    nombreCompleto: z.string().trim().min(1).optional(),
  })
  .refine((d) => Boolean(d.email) !== Boolean(d.usuarioId), {
    message: 'Hace falta el correo o la persona elegida, no las dos.',
    path: ['email'],
  });
export type InvitarColaboradorInput = z.infer<typeof esquemaEntrada>;

export const invitarColaborador: Servicio<InvitarColaboradorInput, { usuarioId: string }> = async (
  input,
  contexto,
) => {
  const datos = validarEntrada(esquemaEntrada, input);
  await verificarPermisoTorneo(contexto, datos.torneoId, 'asignar_colaboradores');

  const pool = obtenerPool();

  // Elegida de la lista del buscador: existe, y su correo se lee de la
  // base —nunca llegó al navegador—, sólo para reenviarle el acceso si
  // todavía no entró.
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

    await asignarColaborador({ torneoId: datos.torneoId, usuarioId: persona.id }, contexto);
    return { usuarioId: persona.id };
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

  await asignarColaborador({ torneoId: datos.torneoId, usuarioId }, contexto);

  return { usuarioId };
};
