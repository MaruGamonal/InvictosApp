import { z } from 'zod';
import type { Servicio } from '@/lib/servicio';
import { obtenerPool } from '@/db/cliente';
import { crearError } from '@/lib/errores';
import { validarEntrada } from '@/lib/validacion';
import { notificar } from '@/services/notificaciones/notificar';
import { obtenerRolesEnEquipo } from '@/lib/permisos';
import { verificarCuentaConfirmada } from '@/lib/cuentaConfirmada';
import { invalidarCacheEquipo } from '@/lib/cache';
import { seguirEquipoAutomaticamente, upsertVinculo } from './_vinculo';

/**
 * UC-53 — Sumarse a un equipo: el camino inverso a `invitarIntegrante`.
 * Siempre con el rol `player`, no parametrizable (`06`, D-85) — los
 * demás roles son designaciones del capitán.
 *
 * **Es inmediato: no espera que el capitán autorice.** Antes creaba un
 * vínculo `requested` y quedaba ahí hasta que el capitán lo resolviera,
 * y en la práctica muchos no lo resuelven nunca: la persona quedaba
 * afuera sin saber por qué, y la única salida era insistir por fuera de
 * la aplicación. El equilibrio se corrió al otro lado — se entra solo,
 * y el capitán saca a quien no corresponda (`quitarIntegrante`).
 *
 * **Por qué sumarse no es tan grave como suena.** Estar en el plantel
 * no habilita a jugar: la lista de buena fe de cada torneo es otra
 * cosa y la confirma el capitán (`confirmarPlantel`, UC-27). Y el rol
 * `player` no habla por el equipo — eso es de capitán y delegado
 * (`ROLES_QUE_HABLAN_POR_EL_EQUIPO`). Lo único que consigue quien se
 * suma es figurar en el plantel hasta que lo saquen.
 *
 * **A quien el capitán sacó no lo deja volver** (`removed`): sin eso,
 * sacar y volver a entrar sería un bucle que el capitán no puede ganar,
 * y "si no corresponde lo saca" dejaría de ser un remedio. Para volver
 * tiene que invitarlo.
 *
 * Notifica `team_member_joined` a Capitán y Delegados: no es un pedido
 * que tengan que resolver, es algo que pasó y que quizás quieran
 * deshacer, así que el enlace va a la gestión del plantel. No notifica
 * si se cruzó con una invitación del propio capitán — ahí aceptaron lo
 * que él propuso, y no hay novedad que contarle.
 *
 * `team_join_requested` y `resolverSolicitudIngreso` siguen existiendo
 * para las solicitudes que quedaron sin responder de antes.
 *
 * Reportado en vivo: exige la cuenta confirmada (`verificarCuentaConfirmada`).
 */

const esquemaEntrada = z.object({ equipoId: z.string().uuid() });
export type SolicitarIngresoInput = z.infer<typeof esquemaEntrada>;

export const solicitarIngreso: Servicio<SolicitarIngresoInput, { estado: 'active' }> = async (
  input,
  contexto,
) => {
  if (!contexto.usuarioId) throw crearError('NO_AUTENTICADO');
  await verificarCuentaConfirmada(contexto);
  const datos = validarEntrada(esquemaEntrada, input);

  const pool = obtenerPool();
  const { rows: equipoRows } = await pool.query<{ estado: string }>(
    'SELECT estado FROM equipo WHERE id = $1',
    [datos.equipoId],
  );
  const equipo = equipoRows[0];
  if (!equipo) throw crearError('NO_ENCONTRADO');
  if (equipo.estado === 'archived') {
    throw crearError('DATOS_INVALIDOS', [
      { campo: 'equipoId', problema: 'Este equipo está archivado.' },
    ]);
  }

  const { rows: perfilRows } = await pool.query<{ id: string }>(
    'SELECT id FROM perfil_deportivo WHERE usuario_id = $1',
    [contexto.usuarioId],
  );
  const perfilId = perfilRows[0]?.id;
  if (!perfilId) throw crearError('NO_ENCONTRADO');

  const rolesActuales = await obtenerRolesEnEquipo(perfilId, datos.equipoId);
  if (rolesActuales.length > 0) {
    throw crearError('DATOS_INVALIDOS', [
      { campo: 'equipoId', problema: 'Ya sos parte de este equipo.' },
    ]);
  }

  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');

    const { estadoResultante, huboCruce } = await upsertVinculo(cliente, {
      equipoId: datos.equipoId,
      perfilId,
      rol: 'player',
      estadoPropuesto: 'requested',
      estadoSiSinContraparte: 'active',
    });

    /**
     * Entrar al plantel trae dos cosas más, y las dos vivían en
     * `resolverSolicitudIngreso` porque era ahí donde alguien pasaba a
     * `active`. Al volver inmediato sumarse, el momento se mudó acá y
     * ellas tienen que venir: seguir al equipo (D-85, D-86) y tirar la
     * ficha cacheada.
     *
     * Reportado en vivo: sin invalidar la caché, quien se sumaba no
     * aparecía en el plantel. Y el síntoma no se parece a la causa —la
     * pantalla ofrece "Dejar equipo", porque eso se calcula con la
     * sesión real, pero la lista de integrantes es la versión vieja—,
     * así que parece que sumarse no funcionó cuando sí funcionó.
     */
    if (estadoResultante === 'active') {
      await seguirEquipoAutomaticamente(cliente, contexto.usuarioId, datos.equipoId);
    }

    await cliente.query('COMMIT');

    if (estadoResultante === 'active') {
      invalidarCacheEquipo(datos.equipoId);
    }

    // `upsertVinculo` no revive un `removed` por una solicitud: el
    // capitán ya decidió, y acá se traduce a un rechazo con motivo en
    // vez de devolver un éxito que no sumó a nadie.
    if (estadoResultante === 'removed') {
      throw crearError('DATOS_INVALIDOS', [
        {
          campo: 'equipoId',
          problema: 'El capitán te dio de baja de este equipo. Pedile que te invite de nuevo.',
        },
      ]);
    }

    // Si se cruzó con una invitación del capitán, el capitán ya sabe:
    // esto es que aceptaron lo que él propuso, no una novedad que
    // quizás quiera deshacer.
    if (huboCruce) {
      return { estado: 'active' };
    }

    const { rows: gestores } = await pool.query<{ perfil_id: string; usuario_id: string | null }>(
      `SELECT ie.perfil_id, pd.usuario_id
         FROM integrante_equipo ie
         JOIN perfil_deportivo pd ON pd.id = ie.perfil_id
         WHERE ie.equipo_id = $1 AND ie.estado_vinculo = 'active' AND ie.rol_equipo IN ('captain', 'delegate')`,
      [datos.equipoId],
    );
    const destinatarios = gestores
      .map((g) => g.usuario_id)
      .filter((id): id is string => id !== null);

    if (destinatarios.length > 0) {
      await notificar(
        {
          tipo: 'team_member_joined',
          entidadOrigenTipo: 'equipo',
          entidadOrigenId: datos.equipoId,
          destinatarios: { usuarioIds: destinatarios },
        },
        contexto,
      );
    }

    return { estado: 'active' };
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
};
