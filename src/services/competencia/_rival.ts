import type { Pool } from 'pg';
import type { Contexto } from '@/lib/contexto';
import { obtenerRolesEnEquipo } from '@/lib/permisos';

/**
 * Quién puede responder a un resultado cargado: **el equipo que no lo
 * cargó**.
 *
 * Un resultado sólo queda `loaded` —esperando respuesta— cuando lo
 * carga el capitán de uno de los dos equipos (`06`, D-95: si lo carga
 * el organizador nace `confirmed`, porque no hay dos versiones que
 * conciliar). Entonces el que tiene algo que decir es el otro: quien
 * cargó ya dio su versión al cargarla.
 *
 * Capitanía **o** delegación, no sólo capitanía: `cargarResultado`
 * notifica a los dos roles cuando queda un resultado por responder, y
 * avisarle a alguien de algo que después no puede hacer es la peor
 * combinación posible. En un equipo amateur, además, el delegado suele
 * ser el que está con el teléfono en la mano.
 */

const ROLES_QUE_RESPONDEN = ['captain', 'delegate'] as const;

export interface PartidoConEquipos {
  equipo_local_id: string;
  equipo_visitante_id: string;
  cargado_por_usuario_id: string | null;
}

/**
 * El equipo rival de quien cargó, o `null` si no se puede determinar
 * —nadie registrado como cargador, o quien cargó no está en ninguno de
 * los dos planteles (un organizador, por ejemplo)—. `null` significa
 * "nadie tiene que responder este resultado", no "cualquiera puede".
 */
export async function resolverEquipoQueResponde(
  pool: Pool,
  partido: PartidoConEquipos,
): Promise<string | null> {
  if (!partido.cargado_por_usuario_id) return null;

  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM perfil_deportivo WHERE usuario_id = $1',
    [partido.cargado_por_usuario_id],
  );
  const perfilDeQuienCargo = rows[0]?.id;
  if (!perfilDeQuienCargo) return null;

  const [enLocal, enVisitante] = await Promise.all([
    obtenerRolesEnEquipo(perfilDeQuienCargo, partido.equipo_local_id),
    obtenerRolesEnEquipo(perfilDeQuienCargo, partido.equipo_visitante_id),
  ]);

  const cargoElLocal = enLocal.some((rol) => ROLES_QUE_RESPONDEN.includes(rol as never));
  const cargoElVisitante = enVisitante.some((rol) => ROLES_QUE_RESPONDEN.includes(rol as never));

  // En los dos equipos a la vez: no hay rival, no hay nada que
  // conciliar. Raro, pero posible — la misma persona en dos planteles.
  if (cargoElLocal && cargoElVisitante) return null;
  if (cargoElLocal) return partido.equipo_visitante_id;
  if (cargoElVisitante) return partido.equipo_local_id;
  return null;
}

/** `true` si quien mira es capitán o delegado de ese equipo. */
export async function puedeResponderPorElEquipo(
  pool: Pool,
  contexto: Contexto,
  equipoId: string,
): Promise<boolean> {
  if (!contexto.usuarioId) return false;
  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM perfil_deportivo WHERE usuario_id = $1',
    [contexto.usuarioId],
  );
  const perfilId = rows[0]?.id;
  if (!perfilId) return false;
  const roles = await obtenerRolesEnEquipo(perfilId, equipoId);
  return roles.some((rol) => ROLES_QUE_RESPONDEN.includes(rol as never));
}

/**
 * `06` D-95: la objeción al resultado que **carga el organizador**.
 *
 * Ese resultado nace `confirmed` —cuenta en la tabla al instante—, pero
 * los equipos conservan la objeción durante las mismas 72 horas de
 * D-60, contadas desde la carga. En un relámpago (ventana del torneo de
 * 3 días o menos, D-99) la ventana no es de horas: cierra cuando el
 * torneo pasa a `finished` (D-100).
 *
 * Cómo se lo reconoce sin un estado nuevo (D-95 lo pide así): está
 * `confirmed` y **nadie lo confirmó** — `fecha_confirmacion_resultado`
 * la escriben sólo `confirmarResultado` (el rival o el plazo) y
 * `resolverDisputa`. Sólo partidos jugados: un walkover no se objeta por
 * esta vía.
 *
 * Una objeción por partido en este camino: si ya hubo una y el
 * organizador la resolvió —dejándolo como estaba o corrigiéndolo—, esa
 * es la palabra final. Sin esto, cada corrección del organizador
 * reabría otra ventana de 72 horas.
 */
export const HORAS_VENTANA_OBJECION = 72;

export interface PartidoParaObjecion {
  id: string;
  estado: string;
  estado_resultado: string;
  fecha_carga_resultado: Date | null;
  fecha_confirmacion_resultado: Date | null;
  equipo_local_id: string;
  equipo_visitante_id: string;
  torneo_estado: string;
  /** `(fecha_fin_estimada::date - fecha_inicio_estimada::date) <= 2`, calculado en SQL como en la tarea horaria. */
  es_relampago: boolean;
}

export interface VentanaDeObjecion {
  abierta: boolean;
  /** Hasta cuándo, si es por plazo; `null` en un relámpago (cierra al finalizar). */
  hasta: Date | null;
}

/** Si el resultado nació confirmado por el organizador y la ventana de objeción sigue abierta. */
export function ventanaDeObjecionDelOrganizador(
  partido: PartidoParaObjecion,
  ahora: Date = new Date(),
): VentanaDeObjecion {
  const nacioConfirmado =
    partido.estado === 'played' &&
    partido.estado_resultado === 'confirmed' &&
    partido.fecha_confirmacion_resultado === null &&
    partido.fecha_carga_resultado !== null;
  if (!nacioConfirmado) return { abierta: false, hasta: null };

  if (partido.es_relampago) {
    return { abierta: partido.torneo_estado !== 'finished', hasta: null };
  }
  const hasta = new Date(
    partido.fecha_carga_resultado!.getTime() + HORAS_VENTANA_OBJECION * 60 * 60 * 1000,
  );
  return { abierta: ahora < hasta, hasta };
}

/**
 * El equipo por el que quien mira puede objetar un resultado cargado por
 * el organizador, o `null`. Cualquiera de los dos: con el organizador
 * cargando, no hay "el que cargó" y "el rival" — los dos son rivales de
 * esa carga.
 */
export async function equipoQueObjetaCargaDelOrganizador(
  pool: Pool,
  contexto: Contexto,
  partido: PartidoParaObjecion,
): Promise<string | null> {
  for (const equipoId of [partido.equipo_local_id, partido.equipo_visitante_id]) {
    if (await puedeResponderPorElEquipo(pool, contexto, equipoId)) return equipoId;
  }
  return null;
}

/** Si el partido ya tuvo una objeción (abierta o resuelta). */
export async function yaTuvoObjecion(pool: Pool, partidoId: string): Promise<boolean> {
  const { rows } = await pool.query(
    'SELECT 1 FROM disputa_resultado WHERE partido_id = $1 LIMIT 1',
    [partidoId],
  );
  return rows.length > 0;
}

/** Columnas de `PartidoParaObjecion`, para no repetir la consulta en cada servicio. */
export const COLUMNAS_PARA_OBJECION = `p.id, p.estado, p.estado_resultado, p.fecha_carga_resultado,
  p.fecha_confirmacion_resultado, p.equipo_local_id, p.equipo_visitante_id,
  t.estado AS torneo_estado,
  COALESCE((t.fecha_fin_estimada::date - t.fecha_inicio_estimada::date) <= 2, false) AS es_relampago`;
