import * as Sentry from '@sentry/nextjs';
import { obtenerPool } from '@/db/cliente';
import { contextoDeSistema } from '@/lib/contexto';
import {
  calcularHitosDeEquipo,
  calcularHitosDeJugador,
  diferenciaDeHitos,
  hitoMasImportante,
  type CampeonatoGanado,
  type HitoCalculado,
  type PartidoDelEquipo,
  type PartidoDelJugador,
  type TipoDeHito,
  type TorneoTerminado,
} from '@/lib/hitos';
import { obtenerCampeonId } from '@/services/competencia/_campeon';
import { notificar } from '@/services/notificaciones/notificar';

/**
 * Hitos de jugadores y equipos (gamificación, etapa 3: M3, M4, M7).
 *
 * **Se recalcula de cero, por dueño.** Para cada persona o equipo se
 * juntan los hechos —partidos con resultado confirmado, goles, jugador
 * del partido, torneos terminados— y `lib/hitos.ts` dice qué hitos le
 * corresponden. Se compara con lo guardado y se aplica la diferencia.
 * Así una corrección o una disputa resuelta rehacen los hitos sin un
 * camino aparte (UC-32: lo que está en disputa no cuenta).
 *
 * **Cuándo corre.** Después de cada hecho que cambia un resultado
 * (`cargarResultado`, `confirmarResultado`, `resolverDisputa`,
 * `registrarNoDisputado`) y al terminar un torneo (`avanzarEstado`).
 * Y una vez por día, por lotes, la tarea `recalcular-hitos`, que llena
 * los históricos y lo que un evento se haya perdido.
 *
 * **Avisos (M7).** Solo de los hitos que dio el hecho que disparó el
 * recálculo: la tarea diaria no avisa nada, así nadie recibe "Llegaste
 * a 10 goles" por un gol de hace un año. Y uno solo por persona: si un
 * partido le dio varios, se avisa el más importante.
 *
 * Como `notificar`, corre fuera de la transacción del hecho y nunca la
 * revierte: las funciones `…DespuesDe…` se tragan el error (lo manda a
 * Sentry), porque un hito que no se calculó lo arregla la tarea diaria,
 * y un resultado que no se guardó por culpa de un hito no lo arregla
 * nadie.
 */

type Pool = ReturnType<typeof obtenerPool>;

/** Qué hecho disparó el recálculo: sus hitos se avisan. */
interface Disparador {
  partidoId?: string;
  torneoId?: string;
}

interface HitoNuevo extends HitoCalculado {
  id: string;
  duenoTipo: 'perfil' | 'equipo';
  duenoId: string;
}

/** Fecha de un partido para un hito: cuando se jugó, o si no cuando se confirmó. */
const FECHA_DE_PARTIDO = `coalesce(p.fecha_hora_programada, p.fecha_confirmacion_resultado, p.fecha_carga_resultado, now())`;

/** Fecha en que terminó un torneo: su último partido confirmado, o la fecha estimada. */
const FECHA_DE_FIN_DE_TORNEO = `coalesce(
  (SELECT max(coalesce(p.fecha_hora_programada, p.fecha_confirmacion_resultado))
   FROM partido p WHERE p.torneo_id = t.id AND p.estado_resultado = 'confirmed'),
  t.fecha_fin_estimada, now())`;

function comoIso(fecha: Date | string): string {
  return fecha instanceof Date ? fecha.toISOString() : new Date(fecha).toISOString();
}

/** El campeón de cada torneo se consulta una vez por recálculo. */
function memoCampeones(pool: Pool) {
  const memo = new Map<string, Promise<string | null>>();
  return (torneoId: string) => {
    if (!memo.has(torneoId)) memo.set(torneoId, obtenerCampeonId(pool, torneoId));
    return memo.get(torneoId)!;
  };
}

async function hechosDeJugador(
  pool: Pool,
  perfilId: string,
  campeonDe: (torneoId: string) => Promise<string | null>,
): Promise<{ partidos: PartidoDelJugador[]; campeonatos: CampeonatoGanado[] }> {
  // "Jugó" un partido quien figura en la alineación, hizo un gol o fue
  // elegido figura: la alineación es opcional y muchos torneos no la
  // cargan. Los partidos no jugados (walkover) no cuentan.
  const { rows } = await pool.query<{
    id: string;
    torneo_id: string;
    fecha: Date;
    goles: string;
    fue_figura: boolean;
  }>(
    `WITH mios AS (
       SELECT partido_id FROM alineacion_partido WHERE perfil_id = $1
       UNION SELECT partido_id FROM evento_partido WHERE perfil_id = $1 AND tipo_evento = 'goal'
       UNION SELECT id FROM partido WHERE jugador_del_partido_perfil_id = $1
     )
     SELECT p.id, p.torneo_id, ${FECHA_DE_PARTIDO} AS fecha,
            (SELECT count(*) FROM evento_partido e
             WHERE e.partido_id = p.id AND e.perfil_id = $1 AND e.tipo_evento = 'goal') AS goles,
            coalesce(p.jugador_del_partido_perfil_id = $1, false) AS fue_figura
     FROM partido p
     JOIN mios m ON m.partido_id = p.id
     WHERE p.estado_resultado = 'confirmed' AND p.estado = 'played'
     ORDER BY fecha ASC, p.id ASC`,
    [perfilId],
  );

  const { rows: torneos } = await pool.query<{ torneo_id: string; equipo_id: string; fecha: Date }>(
    `SELECT DISTINCT ih.torneo_id, ih.equipo_id, ${FECHA_DE_FIN_DE_TORNEO} AS fecha
     FROM integrante_habilitado ih
     JOIN torneo t ON t.id = ih.torneo_id
     WHERE ih.perfil_id = $1 AND ih.rol_en_torneo = 'player' AND t.estado = 'finished'`,
    [perfilId],
  );
  const campeonatos: CampeonatoGanado[] = [];
  for (const t of torneos) {
    if ((await campeonDe(t.torneo_id)) === t.equipo_id) {
      campeonatos.push({ torneoId: t.torneo_id, fecha: comoIso(t.fecha) });
    }
  }

  return {
    partidos: rows.map((f) => ({
      partidoId: f.id,
      torneoId: f.torneo_id,
      fecha: comoIso(f.fecha),
      goles: Number(f.goles),
      fueFigura: f.fue_figura,
    })),
    campeonatos,
  };
}

async function hechosDeEquipo(
  pool: Pool,
  equipoId: string,
  campeonDe: (torneoId: string) => Promise<string | null>,
): Promise<{ partidos: PartidoDelEquipo[]; torneos: TorneoTerminado[] }> {
  const { rows } = await pool.query<{
    id: string;
    torneo_id: string;
    fecha: Date;
    equipo_local_id: string;
    goles_local: number;
    goles_visitante: number;
  }>(
    `SELECT p.id, p.torneo_id, ${FECHA_DE_PARTIDO} AS fecha,
            p.equipo_local_id, p.goles_local, p.goles_visitante
     FROM partido p
     WHERE (p.equipo_local_id = $1 OR p.equipo_visitante_id = $1)
       AND p.estado_resultado = 'confirmed' AND p.estado = 'played'
       AND p.goles_local IS NOT NULL AND p.goles_visitante IS NOT NULL
     ORDER BY fecha ASC, p.id ASC`,
    [equipoId],
  );

  const { rows: terminados } = await pool.query<{ torneo_id: string; fecha: Date }>(
    `SELECT t.id AS torneo_id, ${FECHA_DE_FIN_DE_TORNEO} AS fecha
     FROM inscripcion i
     JOIN torneo t ON t.id = i.torneo_id
     WHERE i.equipo_id = $1 AND i.estado = 'approved' AND t.estado = 'finished'
     ORDER BY fecha ASC, t.id ASC`,
    [equipoId],
  );
  const torneos: TorneoTerminado[] = [];
  for (const t of terminados) {
    torneos.push({
      torneoId: t.torneo_id,
      fecha: comoIso(t.fecha),
      fueCampeon: (await campeonDe(t.torneo_id)) === equipoId,
    });
  }

  return {
    partidos: rows.map((f) => {
      const esLocal = f.equipo_local_id === equipoId;
      return {
        partidoId: f.id,
        torneoId: f.torneo_id,
        fecha: comoIso(f.fecha),
        golesPropios: Number(esLocal ? f.goles_local : f.goles_visitante),
        golesRival: Number(esLocal ? f.goles_visitante : f.goles_local),
      };
    }),
    torneos,
  };
}

/** Aplica la diferencia para un dueño y devuelve los hitos agregados. */
async function guardarHitos(
  pool: Pool,
  duenoTipo: 'perfil' | 'equipo',
  duenoId: string,
  calculados: HitoCalculado[],
): Promise<HitoNuevo[]> {
  const columna = duenoTipo === 'perfil' ? 'perfil_id' : 'equipo_id';
  const { rows: guardados } = await pool.query<{
    id: string;
    clave: string;
    partido_id: string | null;
    torneo_id: string | null;
  }>(`SELECT id, clave, partido_id, torneo_id FROM hito WHERE ${columna} = $1`, [duenoId]);

  const { agregar, borrar } = diferenciaDeHitos(
    guardados.map((g) => ({
      id: g.id,
      clave: g.clave,
      partidoId: g.partido_id,
      torneoId: g.torneo_id,
    })),
    calculados,
  );

  const cliente = await pool.connect();
  const nuevos: HitoNuevo[] = [];
  try {
    await cliente.query('BEGIN');
    // Primero lo que se va: un hito que cambió de partido conserva su
    // clave, y el índice único no admite las dos filas a la vez.
    if (borrar.length > 0) {
      await cliente.query('DELETE FROM hito WHERE id = ANY($1::uuid[])', [borrar]);
    }
    for (const h of agregar) {
      const { rows } = await cliente.query<{ id: string }>(
        `INSERT INTO hito (${columna}, tipo, clave, partido_id, torneo_id, fecha)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [duenoId, h.tipo, h.clave, h.partidoId, h.torneoId, h.fecha],
      );
      nuevos.push({ ...h, id: rows[0]!.id, duenoTipo, duenoId });
    }
    await cliente.query(
      `INSERT INTO recalculo_de_hitos (dueno_tipo, dueno_id, ultima_vez) VALUES ($1, $2, now())
       ON CONFLICT (dueno_tipo, dueno_id) DO UPDATE SET ultima_vez = now()`,
      [duenoTipo, duenoId],
    );
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
  return nuevos;
}

function loDioElDisparador(h: HitoCalculado, disparador: Disparador): boolean {
  if (disparador.partidoId) return h.partidoId === disparador.partidoId;
  if (disparador.torneoId) return h.partidoId === null && h.torneoId === disparador.torneoId;
  return false;
}

/** Un aviso por persona: el hito más importante de los que le tocaron. */
async function avisar(pool: Pool, nuevos: HitoNuevo[]): Promise<void> {
  if (nuevos.length === 0) return;
  const porUsuario = new Map<string, HitoNuevo[]>();

  const perfiles = [
    ...new Set(nuevos.filter((h) => h.duenoTipo === 'perfil').map((h) => h.duenoId)),
  ];
  if (perfiles.length > 0) {
    const { rows } = await pool.query<{ id: string; usuario_id: string }>(
      'SELECT id, usuario_id FROM perfil_deportivo WHERE id = ANY($1::uuid[]) AND usuario_id IS NOT NULL',
      [perfiles],
    );
    for (const fila of rows) {
      const suyos = nuevos.filter((h) => h.duenoTipo === 'perfil' && h.duenoId === fila.id);
      porUsuario.set(fila.usuario_id, [...(porUsuario.get(fila.usuario_id) ?? []), ...suyos]);
    }
  }

  const equipos = [
    ...new Set(nuevos.filter((h) => h.duenoTipo === 'equipo').map((h) => h.duenoId)),
  ];
  if (equipos.length > 0) {
    // Quienes integran el equipo hoy, con cuenta: es un logro de todos.
    const { rows } = await pool.query<{ equipo_id: string; usuario_id: string }>(
      `SELECT DISTINCT ie.equipo_id, pd.usuario_id
       FROM integrante_equipo ie
       JOIN perfil_deportivo pd ON pd.id = ie.perfil_id
       WHERE ie.equipo_id = ANY($1::uuid[]) AND ie.estado_vinculo = 'active'
         AND pd.usuario_id IS NOT NULL`,
      [equipos],
    );
    for (const fila of rows) {
      const delEquipo = nuevos.filter(
        (h) => h.duenoTipo === 'equipo' && h.duenoId === fila.equipo_id,
      );
      porUsuario.set(fila.usuario_id, [...(porUsuario.get(fila.usuario_id) ?? []), ...delEquipo]);
    }
  }

  // `notificar` recibe un origen y muchos destinatarios: se agrupa por
  // el hito que le toca avisar a cada uno.
  const usuariosPorHito = new Map<string, string[]>();
  for (const [usuarioId, hitos] of porUsuario) {
    const elegido = hitoMasImportante(hitos);
    if (!elegido) continue;
    usuariosPorHito.set(elegido.id, [...(usuariosPorHito.get(elegido.id) ?? []), usuarioId]);
  }
  for (const [hitoId, usuarioIds] of usuariosPorHito) {
    await notificar(
      {
        tipo: 'milestone_reached',
        entidadOrigenTipo: 'hito',
        entidadOrigenId: hitoId,
        destinatarios: { usuarioIds },
      },
      contextoDeSistema(),
    );
  }
}

/**
 * Recalcula los hitos de estas personas y equipos. Devuelve los
 * agregados; con `disparador`, avisa los que dio ese hecho.
 */
export async function recalcularHitos(
  duenos: { perfilIds?: string[]; equipoIds?: string[] },
  disparador?: Disparador,
): Promise<{ agregados: number }> {
  const pool = obtenerPool();
  const campeonDe = memoCampeones(pool);
  const nuevos: HitoNuevo[] = [];

  for (const perfilId of new Set(duenos.perfilIds ?? [])) {
    const { partidos, campeonatos } = await hechosDeJugador(pool, perfilId, campeonDe);
    nuevos.push(
      ...(await guardarHitos(
        pool,
        'perfil',
        perfilId,
        calcularHitosDeJugador(partidos, campeonatos),
      )),
    );
  }
  for (const equipoId of new Set(duenos.equipoIds ?? [])) {
    const { partidos, torneos } = await hechosDeEquipo(pool, equipoId, campeonDe);
    nuevos.push(
      ...(await guardarHitos(pool, 'equipo', equipoId, calcularHitosDeEquipo(partidos, torneos))),
    );
  }

  if (disparador)
    await avisar(
      pool,
      nuevos.filter((h) => loDioElDisparador(h, disparador)),
    );
  return { agregados: nuevos.length };
}

/**
 * Después de que cambió el resultado de un partido. Entran quienes
 * jugaron, hicieron goles o fueron figura, y también quienes ya tenían
 * un hito por ese partido: si la corrección les sacó el gol, ya no
 * figuran en el partido y sin esto se quedarían con el hito.
 */
export async function recalcularHitosDespuesDelPartido(partidoId: string): Promise<void> {
  try {
    const pool = obtenerPool();
    const { rows: partido } = await pool.query<{
      equipo_local_id: string;
      equipo_visitante_id: string;
    }>('SELECT equipo_local_id, equipo_visitante_id FROM partido WHERE id = $1', [partidoId]);
    if (!partido[0]) return;
    const { rows: perfiles } = await pool.query<{ perfil_id: string }>(
      `SELECT perfil_id FROM evento_partido WHERE partido_id = $1
       UNION SELECT perfil_id FROM alineacion_partido WHERE partido_id = $1
       UNION SELECT jugador_del_partido_perfil_id FROM partido
             WHERE id = $1 AND jugador_del_partido_perfil_id IS NOT NULL
       UNION SELECT perfil_id FROM hito WHERE partido_id = $1 AND perfil_id IS NOT NULL`,
      [partidoId],
    );
    await recalcularHitos(
      {
        perfilIds: perfiles.map((f) => f.perfil_id),
        equipoIds: [partido[0].equipo_local_id, partido[0].equipo_visitante_id],
      },
      { partidoId },
    );
  } catch (error) {
    Sentry.captureException(error, { tags: { tarea: 'hitos' }, extra: { partidoId } });
  }
}

/** Después de que un torneo terminó: campeón y torneos terminados. */
export async function recalcularHitosDespuesDelTorneo(torneoId: string): Promise<void> {
  try {
    const pool = obtenerPool();
    const { rows: equipos } = await pool.query<{ equipo_id: string }>(
      `SELECT equipo_id FROM inscripcion WHERE torneo_id = $1 AND estado = 'approved'`,
      [torneoId],
    );
    const { rows: perfiles } = await pool.query<{ perfil_id: string }>(
      `SELECT DISTINCT perfil_id FROM integrante_habilitado
       WHERE torneo_id = $1 AND rol_en_torneo = 'player'`,
      [torneoId],
    );
    await recalcularHitos(
      { perfilIds: perfiles.map((f) => f.perfil_id), equipoIds: equipos.map((f) => f.equipo_id) },
      { torneoId },
    );
  } catch (error) {
    Sentry.captureException(error, { tags: { tarea: 'hitos' }, extra: { torneoId } });
  }
}

export type { TipoDeHito };

const MAXIMO_POR_CORRIDA = 200;
const MILISEGUNDOS_DE_PRESUPUESTO = 45_000;

export interface ResumenRecalculoHitos {
  procesados: number;
  agregados: number;
  fallidos: Array<{ dueno: string; error: string }>;
  /** `true` si se cortó por tiempo o se llenó el lote: hay más para la próxima. */
  puedeHaberMas: boolean;
}

/**
 * La tarea diaria (`/api/tareas/recalcular-hitos`). Recorre a quienes
 * tienen algo que pueda dar hitos, empezando por quien nunca se calculó
 * y después por el que hace más que no, en lotes y con presupuesto de
 * tiempo, como el score. **No avisa nada**: completa los históricos y
 * lo que un evento se haya perdido, y eso no es una novedad para nadie.
 */
export async function recalcularHitosPendientes(): Promise<ResumenRecalculoHitos> {
  const comenzoEn = Date.now();
  const pool = obtenerPool();
  const resumen: ResumenRecalculoHitos = {
    procesados: 0,
    agregados: 0,
    fallidos: [],
    puedeHaberMas: false,
  };

  const { rows: duenos } = await pool.query<{ tipo: 'perfil' | 'equipo'; id: string }>(
    `SELECT d.tipo, d.id FROM (
       SELECT 'equipo' AS tipo, e.id FROM equipo e
       WHERE EXISTS (
         SELECT 1 FROM partido p
         WHERE (p.equipo_local_id = e.id OR p.equipo_visitante_id = e.id)
           AND p.estado_resultado = 'confirmed'
       )
       UNION ALL
       SELECT 'perfil' AS tipo, pd.id FROM perfil_deportivo pd
       WHERE EXISTS (SELECT 1 FROM alineacion_partido a WHERE a.perfil_id = pd.id)
          OR EXISTS (SELECT 1 FROM evento_partido ev WHERE ev.perfil_id = pd.id AND ev.tipo_evento = 'goal')
          OR EXISTS (SELECT 1 FROM partido p WHERE p.jugador_del_partido_perfil_id = pd.id)
          OR EXISTS (
            SELECT 1 FROM integrante_habilitado ih JOIN torneo t ON t.id = ih.torneo_id
            WHERE ih.perfil_id = pd.id AND ih.rol_en_torneo = 'player' AND t.estado = 'finished'
          )
     ) d
     LEFT JOIN recalculo_de_hitos r ON r.dueno_tipo = d.tipo AND r.dueno_id = d.id
     ORDER BY r.ultima_vez ASC NULLS FIRST
     LIMIT $1`,
    [MAXIMO_POR_CORRIDA],
  );
  resumen.puedeHaberMas = duenos.length === MAXIMO_POR_CORRIDA;

  for (const dueno of duenos) {
    if (Date.now() - comenzoEn > MILISEGUNDOS_DE_PRESUPUESTO) {
      resumen.puedeHaberMas = true;
      break;
    }
    try {
      const { agregados } = await recalcularHitos(
        dueno.tipo === 'perfil' ? { perfilIds: [dueno.id] } : { equipoIds: [dueno.id] },
      );
      resumen.agregados += agregados;
    } catch (error) {
      resumen.fallidos.push({
        dueno: `${dueno.tipo}:${dueno.id}`,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    resumen.procesados += 1;
  }
  return resumen;
}
