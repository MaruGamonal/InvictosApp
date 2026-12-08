import { obtenerPool } from '@/db/cliente';
import { crearError } from './errores';
import type { Contexto } from './contexto';

/**
 * Resolución de permisos (`10`, 2.3 / T4). Los permisos no viven en la
 * cuenta: viven en el vínculo de la persona con una cosa puntual (`06`,
 * D-23, D-32). Hay exactamente tres vínculos, y **ningún archivo de
 * `src/services/` debería consultarlos por su cuenta** — todos pasan por
 * las funciones de este módulo. (Lo verifica `permisos.arquitectura.test.ts`.)
 *
 * | Vínculo | Tabla | Alcance |
 * |---|---|---|
 * | Persona ↔ equipo | integrante_equipo | Ese equipo |
 * | Persona ↔ organización | miembro_organizacion | Todos los torneos de esa organización |
 * | Persona ↔ torneo | colaborador_torneo | Un torneo puntual |
 *
 * Todas las funciones de verificación reciben el `Contexto` de la
 * invocación, no un `usuarioId` suelto: un contexto de sistema
 * (`esSistema: true`, `10`, 2.10) pasa siempre — es como las tareas
 * programadas ejecutan la misma lógica que un usuario sin que haga falta
 * un usuario detrás.
 */

export type RolOrganizacion = 'owner' | 'admin' | null;
export type RolEquipo = 'captain' | 'delegate' | 'player' | 'coach';

/**
 * Los dos roles que **hablan por el equipo** hacia afuera: cargar el
 * resultado de un partido, confirmarlo u objetarlo, gestionar el
 * plantel.
 *
 * Está acá y no repetido en cada servicio porque ya estuvo repetido y
 * se desincronizó: `_rival.ts` aceptaba capitán y delegado para
 * responder un resultado, `cargarResultado` sólo capitán para
 * cargarlo, y el mismo servicio le **notificaba** a los dos. Un
 * delegado se enteraba del partido, podía discutir el resultado y no
 * podía cargarlo — y UC-31 y UC-34 lo nombran desde siempre.
 *
 * La excepción deliberada es `accion_de_capitan` (`02`, UC-13): hay
 * cosas que son del capitán y de nadie más, y ésas piden `'captain'`
 * explícito, no esta lista.
 */
export const ROLES_QUE_HABLAN_POR_EL_EQUIPO: readonly RolEquipo[] = ['captain', 'delegate'];

export type AccionOrganizacion =
  | 'actualizar_organizacion'
  | 'solicitar_verificacion'
  | 'gestionar_torneos'
  | 'gestionar_colaboradores'
  | 'gestionar_administradores'
  | 'transferir_titularidad';

export type AccionTorneo =
  | 'configurar_torneo'
  | 'resolver_inscripciones'
  | 'asignar_colaboradores'
  | 'cargar_resultados'
  | 'programar_partidos'
  | 'registrar_no_disputados';

export type AccionEquipo =
  /** Cualquier integrante activo: el equipo se gestiona entre todos. */
  | 'gestionar_plantel'
  /** Cualquier integrante activo. */
  | 'inscribir_a_torneo'
  /** Capitán o Delegado: sacar a alguien del plantel. */
  | 'quitar_integrante'
  /** Capitán exclusivamente. */
  | 'accion_de_capitan';

/** Roles activos de una persona en un equipo puntual. */
export async function obtenerRolesEnEquipo(
  usuarioPerfilId: string,
  equipoId: string,
): Promise<RolEquipo[]> {
  const pool = obtenerPool();
  const { rows } = await pool.query<{ rol_equipo: RolEquipo }>(
    `SELECT rol_equipo FROM integrante_equipo
     WHERE perfil_id = $1 AND equipo_id = $2 AND estado_vinculo = 'active'`,
    [usuarioPerfilId, equipoId],
  );
  return rows.map((r) => r.rol_equipo);
}

/**
 * ¿Esta persona tiene un pedido de ingreso sin responder en este
 * equipo? No es un rol —quien pidió sumarse todavía no es nada del
 * equipo— pero es el mismo vínculo, leído de la misma tabla.
 *
 * Vive acá y no en el servicio que lo muestra porque la regla de T4 es
 * que las tablas de vínculo las lee este módulo: un servicio que las
 * consulta por su cuenta termina, tarde o temprano, decidiendo un
 * permiso con esa lectura. Mismo vínculo que mira
 * `retirarSolicitudIngreso`: `requested` sobre el rol `player`, que es
 * lo único que `solicitarIngreso` pide (`06`, D-85).
 */
export async function tieneSolicitudDeIngresoPendiente(
  usuarioPerfilId: string,
  equipoId: string,
): Promise<boolean> {
  const pool = obtenerPool();
  const { rows } = await pool.query(
    `SELECT 1 FROM integrante_equipo
     WHERE perfil_id = $1 AND equipo_id = $2
       AND rol_equipo = 'player' AND estado_vinculo = 'requested'`,
    [usuarioPerfilId, equipoId],
  );
  return rows.length > 0;
}

/**
 * Ids de los equipos que la persona integra — todos, con cualquier rol,
 * porque inscribir a un torneo lo puede hacer cualquier integrante
 * activo (`verificarPermisoEquipo`). Alimenta selectores de "a cuál de
 * mis equipos" sin que cada uno reimplemente el mismo criterio.
 *
 * Tiene que decir lo mismo que `verificarPermisoEquipo` para
 * `inscribir_a_torneo`: si acá quedara más cerrado, el equipo no
 * aparecería en el selector aunque la acción estuviera permitida, y el
 * síntoma sería "no puedo inscribir a mi equipo" sin ningún error.
 */
export async function listarEquiposGestionablesPorPerfil(
  usuarioPerfilId: string,
): Promise<string[]> {
  const pool = obtenerPool();
  const { rows } = await pool.query<{ equipo_id: string }>(
    `SELECT DISTINCT equipo_id FROM integrante_equipo
     WHERE perfil_id = $1 AND estado_vinculo = 'active'`,
    [usuarioPerfilId],
  );
  return rows.map((r) => r.equipo_id);
}

/** Rol de una persona en una organización (`owner`, `admin`, o `null` si no es miembro). */
export async function obtenerRolEnOrganizacion(
  usuarioId: string,
  organizacionId: string,
): Promise<RolOrganizacion> {
  const pool = obtenerPool();
  const { rows } = await pool.query<{ rol: 'owner' | 'admin' }>(
    `SELECT rol FROM miembro_organizacion WHERE usuario_id = $1 AND organizacion_id = $2`,
    [usuarioId, organizacionId],
  );
  // owner pesa más que admin si por algún motivo hubiera dos filas (no debería).
  return rows.find((r) => r.rol === 'owner')?.rol ?? rows[0]?.rol ?? null;
}

export interface OrganizacionVinculada {
  organizacionId: string;
  rol: 'owner' | 'admin';
}

/**
 * Organizaciones activas donde la persona es Titular o Administrador,
 * Titular primero — alimenta `resolverOrganizacionActiva` (panel de
 * Organizador, `/organizador/gestionar`), que necesita saber a cuál
 * organización entrar sin decidirlo consultando `miembro_organizacion`
 * por su cuenta.
 */
export async function listarOrganizacionesVinculadas(
  usuarioId: string,
): Promise<OrganizacionVinculada[]> {
  const pool = obtenerPool();
  const { rows } = await pool.query<{ organizacion_id: string; rol: 'owner' | 'admin' }>(
    `SELECT mo.organizacion_id, mo.rol
     FROM miembro_organizacion mo
     JOIN organizacion o ON o.id = mo.organizacion_id
     WHERE mo.usuario_id = $1 AND o.estado = 'active'
     ORDER BY (mo.rol = 'owner') DESC, mo.organizacion_id`,
    [usuarioId],
  );
  return rows.map((fila) => ({ organizacionId: fila.organizacion_id, rol: fila.rol }));
}

/** Si una persona es colaboradora activa de un torneo puntual. */
export async function esColaboradorActivo(usuarioId: string, torneoId: string): Promise<boolean> {
  const pool = obtenerPool();
  const { rows } = await pool.query(
    `SELECT 1 FROM colaborador_torneo WHERE usuario_id = $1 AND torneo_id = $2 AND estado = 'active'`,
    [usuarioId, torneoId],
  );
  return rows.length > 0;
}

async function obtenerOrganizacionDelTorneo(torneoId: string): Promise<string | null> {
  const pool = obtenerPool();
  const { rows } = await pool.query<{ organizacion_id: string }>(
    'SELECT organizacion_id FROM torneo WHERE id = $1',
    [torneoId],
  );
  return rows[0]?.organizacion_id ?? null;
}

/**
 * Verifica que el contexto pueda hacer `accion` sobre la organización, y
 * lanza el error exacto de `10`, 8.2 cuando no puede.
 *
 * El Titular puede todo. El Administrador puede gestionar torneos y
 * colaboradores, pero no crear/quitar Administradores (`06`, D-64) ni
 * transferir la titularidad — eso es del Titular exclusivamente.
 */
export async function verificarPermisoOrganizacion(
  contexto: Contexto,
  organizacionId: string,
  accion: AccionOrganizacion,
): Promise<void> {
  if (contexto.esSistema) return;
  if (!contexto.usuarioId) throw crearError('NO_AUTENTICADO');

  const rol = await obtenerRolEnOrganizacion(contexto.usuarioId, organizacionId);

  if (rol === 'owner') return;

  if (rol === 'admin') {
    if (
      accion === 'actualizar_organizacion' ||
      accion === 'gestionar_torneos' ||
      accion === 'gestionar_colaboradores'
    ) {
      return;
    }
    if (accion === 'gestionar_administradores') throw crearError('ADMIN_NO_PUEDE_GESTIONAR_ADMINS');
    if (accion === 'transferir_titularidad') throw crearError('ROL_TITULAR_NO_GESTIONABLE');
    // 'solicitar_verificacion' es exclusivo del Titular (`10`, 4.2): cae al SIN_PERMISO de abajo.
  }

  throw crearError('SIN_PERMISO');
}

/**
 * Verifica que el contexto pueda hacer `accion` sobre un torneo puntual.
 * El rol de organización (Titular/Administrador) habilita todo; el
 * Colaborador solo las tres acciones fijas de `06`, D-32, y solo en el
 * torneo al que está asignado — nunca en otro, aunque sea de la misma
 * organización.
 */
export async function verificarPermisoTorneo(
  contexto: Contexto,
  torneoId: string,
  accion: AccionTorneo,
): Promise<void> {
  if (contexto.esSistema) return;
  if (!contexto.usuarioId) throw crearError('NO_AUTENTICADO');

  const organizacionId = await obtenerOrganizacionDelTorneo(torneoId);
  if (!organizacionId) throw crearError('NO_ENCONTRADO');

  const rolOrganizacion = await obtenerRolEnOrganizacion(contexto.usuarioId, organizacionId);
  if (rolOrganizacion === 'owner' || rolOrganizacion === 'admin') return;

  const accionesDeColaborador: AccionTorneo[] = [
    'cargar_resultados',
    'programar_partidos',
    'registrar_no_disputados',
  ];
  if (
    accionesDeColaborador.includes(accion) &&
    (await esColaboradorActivo(contexto.usuarioId, torneoId))
  ) {
    return;
  }

  throw crearError('SIN_PERMISO');
}

/**
 * Quiénes gestionan un torneo, como lista: la dueña de la organización,
 * sus administradores, y los colaboradores asignados a ese torneo.
 *
 * Es **el mismo conjunto** que `verificarPermisoTorneo` deja pasar para
 * `cargar_resultados`, escrito como consulta en vez de como chequeo.
 * Vive acá y no en el servicio que lo usa por la regla de T4: el
 * criterio de quién puede qué se decide en un solo archivo, aunque lo
 * que se necesite sea la lista y no el sí o el no.
 *
 * Lo usa T29 para avisarle de una objeción a quien puede resolverla —
 * avisarle a alguien de algo que después no puede hacer es la peor
 * combinación posible.
 *
 * Por la misma razón, `incluirColaboradores: false` deja sólo a quienes
 * **definen** el torneo (titular y administradores): un colaborador
 * opera, no resuelve inscripciones (`06`, D-32), así que avisarle de
 * una inscripción nueva es avisarle de algo que no puede hacer.
 */
export async function usuariosQueGestionanElTorneo(
  torneoId: string,
  { incluirColaboradores = true }: { incluirColaboradores?: boolean } = {},
): Promise<string[]> {
  const pool = obtenerPool();
  const { rows } = await pool.query<{ usuario_id: string | null }>(
    `SELECT o.usuario_titular_id AS usuario_id
     FROM torneo t JOIN organizacion o ON o.id = t.organizacion_id
     WHERE t.id = $1
     UNION
     SELECT mo.usuario_id
     FROM torneo t JOIN miembro_organizacion mo ON mo.organizacion_id = t.organizacion_id
     WHERE t.id = $1 AND mo.rol = 'admin'
     UNION
     SELECT ct.usuario_id
     FROM colaborador_torneo ct
     WHERE ct.torneo_id = $1 AND ct.estado = 'active' AND $2`,
    [torneoId, incluirColaboradores],
  );
  return rows.map((f) => f.usuario_id).filter((id): id is string => id !== null);
}

/**
 * Verifica que el contexto pueda hacer `accion` sobre un equipo. Son
 * tres niveles, de más abierto a más cerrado.
 *
 * **Cualquier integrante activo** gestiona el plantel y las
 * inscripciones. Antes era de Capitán y Delegado (`06`, D-25), y se
 * abrió a pedido: los equipos amateur se organizan entre todos, y
 * depender de que una sola persona entre a la aplicación dejaba
 * solicitudes sin responder e inscripciones sin hacer. Es deliberado
 * que sea amplio — el equipo se gobierna solo, y si hace falta
 * restringirlo se restringe acá, en un lugar.
 *
 * **Capitán o Delegado** para `quitar_integrante`: sacar a alguien es
 * lo único de la gestión diaria que no se abrió. Es la contracara de
 * que sumarse sea inmediato (`solicitarIngreso`), y si cualquiera
 * pudiera sacar a cualquiera, dos personas podrían estar todo el día
 * sacándose la una a la otra.
 *
 * **Capitán exclusivamente** para `accion_de_capitan`: designar o
 * quitar roles internos y archivar el equipo (`10`, 4.3) — el día a
 * día se comparte, pero quién manda no se reconfigura entre todos.
 *
 * `usuarioPerfilId` es el `perfil_deportivo_id` de quien invoca, no su
 * `usuario_id`: este vínculo se resuelve contra la identidad deportiva
 * (`03`, 3.6), que es la que puede no tener cuenta.
 */
export async function verificarPermisoEquipo(
  contexto: Contexto,
  usuarioPerfilId: string | null,
  equipoId: string,
  accion: AccionEquipo,
): Promise<void> {
  if (contexto.esSistema) return;
  if (!contexto.usuarioId || !usuarioPerfilId) throw crearError('NO_AUTENTICADO');

  const roles = await obtenerRolesEnEquipo(usuarioPerfilId, equipoId);

  if (accion === 'accion_de_capitan') {
    if (!roles.includes('captain')) throw crearError('SIN_PERMISO');
    return;
  }

  if (accion === 'quitar_integrante') {
    if (!roles.some((rol) => ROLES_QUE_HABLAN_POR_EL_EQUIPO.includes(rol))) {
      throw crearError('SIN_PERMISO');
    }
    return;
  }

  // Alcanza con integrar el plantel. `obtenerRolesEnEquipo` devuelve
  // sólo vínculos `active`, así que una invitación sin responder o una
  // baja no habilitan nada.
  if (roles.length === 0) throw crearError('SIN_PERMISO');
}

/**
 * El Capitán es único por equipo y no puede dejar de serlo sin haber
 * designado reemplazo antes (`02`, UC-13). Lo verifica quien vaya a
 * ejecutar la baja (T19), antes de escribir `left`.
 */
export async function verificarPuedeDejarEquipo(equipoId: string, perfilId: string): Promise<void> {
  const pool = obtenerPool();
  const { rows } = await pool.query<{ perfil_capitan_id: string }>(
    'SELECT perfil_capitan_id FROM equipo WHERE id = $1',
    [equipoId],
  );
  if (rows[0]?.perfil_capitan_id === perfilId) {
    throw crearError('CAPITAN_SIN_REEMPLAZO');
  }
}

/**
 * Un torneo en `draft` solo es visible para quien administra su
 * organización. Para cualquier otro, la respuesta es `NO_ENCONTRADO` — no
 * `SIN_PERMISO` — para no confirmarle a un desconocido que ese torneo
 * existe (`10`, 2.3).
 */
export async function verificarPuedeVerTorneo(
  contexto: Contexto,
  torneo: { id: string; organizacionId: string; estado: string },
): Promise<void> {
  if (contexto.esSistema || torneo.estado !== 'draft') return;

  const rol = contexto.usuarioId
    ? await obtenerRolEnOrganizacion(contexto.usuarioId, torneo.organizacionId)
    : null;
  const esColaborador = contexto.usuarioId
    ? await esColaboradorActivo(contexto.usuarioId, torneo.id)
    : false;

  if (rol === 'owner' || rol === 'admin' || esColaborador) return;

  throw crearError('NO_ENCONTRADO');
}
