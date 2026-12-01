import { z } from 'zod';
import { ESTADOS_QUE_ESPERAN_RESULTADO, GOLES_MAXIMOS_POR_EQUIPO } from '@/lib/marcador';
import type { Contexto } from '@/lib/contexto';
import type { Servicio } from '@/lib/servicio';
import { obtenerPool } from '@/db/cliente';
import { crearError, esErrorDeAplicacion } from '@/lib/errores';
import { validarEntrada } from '@/lib/validacion';
import {
  obtenerRolesEnEquipo,
  verificarPermisoTorneo,
  ROLES_QUE_HABLAN_POR_EL_EQUIPO,
} from '@/lib/permisos';
import { invalidarCacheEquipo, invalidarCacheTorneo } from '@/lib/cache';
import { notificar } from '@/services/notificaciones/notificar';
import { aplicarResultadoAPosicion } from '@/services/posiciones/_recalcularPosicion';

/**
 * UC-31 — El servicio más invocado del sistema (`11`, T15): **nunca puede
 * existir un resultado cargado que no se refleje en la tabla, ni una
 * tabla que no se explique por los resultados cargados**. Todo pasa en
 * una única transacción, en el orden fijado por `10`, 4.7:
 *
 * 1. Permiso: capitán de alguno de los dos equipos, u organizador o
 *    colaborador asignado (`06`, D-07b) — lo primero pasa por
 *    `verificarPermisoTorneo` (T4); lo segundo, al fallar con
 *    `SIN_PERMISO`, cae a mirar si la persona capitanea alguno de los
 *    dos equipos.
 * 2. `version` del partido → `CONFLICTO_DE_VERSION` si cambió desde que
 *    se leyó (`10`, 2.5 / T-03): es el escenario real de dos
 *    colaboradores cargando la misma fecha desde el mismo complejo. El
 *    `UPDATE` mismo lleva `AND version = $version` en el `WHERE` —la
 *    lectura previa solo evita el viaje a la transacción cuando ya se
 *    sabe que va a fallar—, porque entre esa lectura y el `UPDATE` puede
 *    colarse otra escritura: sin el `WHERE` repitiendo la condición, dos
 *    cargas concurrentes que leyeron la misma versión se pisarían en
 *    silencio en vez de que la segunda reciba `CONFLICTO_DE_VERSION`.
 * 3. El torneo tiene que estar `in_progress`, y el partido no `cancelled`.
 * 4. Escribe goles, pasa a `played` y fija `estado_resultado`: `loaded`
 *    si cargó un capitán, `confirmed` si cargó el organizador o un
 *    colaborador — nace confirmado, pero eso no cierra la objeción
 *    (`06`, D-95; la objeción en sí es T29, fuera de este ticket).
 * 5. Recalcula `posicion` de los dos equipos como una diferencia, nunca
 *    la tabla entera (`_recalcularPosicion.ts`); si es una corrección
 *    sobre un resultado ya jugado, revierte el efecto anterior y aplica
 *    el nuevo en la misma escritura.
 * 6. **[T30]** `eventos` es opcional (UC-34): goles y tarjetas
 *    atribuidos a alguien de la **lista de buena fe de este torneo**
 *    (`integrante_habilitado`, `06` D-26) — nunca del plantel permanente.
 *    Solo se acreditan goles a `rol_en_torneo = 'player'`; las tarjetas
 *    también al `coach`. Si `eventos` viene indefinido, no se toca nada
 *    (corrección de marcador sin tocar la planilla); si viene (aunque sea
 *    vacío), reemplaza por completo lo cargado antes para este partido:
 *    revierte el acumulado anterior de `estadistica_jugador` y aplica el
 *    nuevo, en la misma transacción — mismo criterio que el marcador.
 *
 * 7. **[UC-38]** `alineaciones` es opcional, con la misma regla que
 *    `eventos`: quiénes jugaron, por equipo, entre los habilitados como
 *    `player` de ese equipo. Es lo que hace que
 *    `estadistica_jugador.partidos_jugados` exista: esa columna estaba
 *    en el esquema desde el principio y **nadie la escribía**, porque no
 *    había de dónde sacar el dato. `integrante_habilitado` dice quién
 *    podía jugar, no quién jugó — un suplente que no entró está
 *    habilitado igual.
 *
 *    No es obligatoria a propósito: esto es fútbol amateur y obligar a
 *    cargar once nombres por equipo para anotar un 2 a 1 haría que no se
 *    cargue nada. Quien la carga, tiene el historial; quien no, queda
 *    como antes.
 *
 * Fuera de alcance: confirmación/disputa del otro equipo (T29), partidos
 * no disputados (T16), sanciones automáticas por tarjetas (`06`, D-34b).
 */

const TIPOS_EVENTO = ['goal', 'own_goal', 'yellow_card', 'red_card'] as const;
type TipoEvento = (typeof TIPOS_EVENTO)[number];

/** Lo que cambia en `estadistica_jugador` para una persona en un equipo. */
interface DeltaDeEstadistica {
  perfilId: string;
  equipoId: string;
  partidos: number;
  goles: number;
  amarillas: number;
  rojas: number;
}

const esquemaEvento = z.object({
  perfilId: z.string().uuid(),
  equipoId: z.string().uuid(),
  tipoEvento: z.enum(TIPOS_EVENTO),
  minuto: z.number().int().min(0).optional(),
});
export type EventoResultadoInput = z.infer<typeof esquemaEvento>;

const esquemaAlineacion = z.object({
  perfilId: z.string().uuid(),
  equipoId: z.string().uuid(),
  /** Titular o suplente que entró: las dos cosas cuentan como jugado. */
  fueTitular: z.boolean().optional(),
});
export type AlineacionResultadoInput = z.infer<typeof esquemaAlineacion>;

const esquemaEntrada = z.object({
  partidoId: z.string().uuid(),
  version: z.number().int().positive(),
  golesLocal: z.number().int().min(0).max(GOLES_MAXIMOS_POR_EQUIPO),
  golesVisitante: z.number().int().min(0).max(GOLES_MAXIMOS_POR_EQUIPO),
  /** UC-34, opcional: si viene, reemplaza por completo la planilla de este partido. */
  eventos: z.array(esquemaEvento).optional(),
  /**
   * Quiénes jugaron, por equipo. Opcional y con la misma regla que
   * `eventos`: sin mandarla no se toca, mandándola —aunque sea vacía—
   * reemplaza la anterior entera.
   */
  alineaciones: z.array(esquemaAlineacion).optional(),
  /**
   * Opcional: `null` lo quita, sin mandarlo se deja como está. Igual que
   * `eventos`, solo alguien elegible (`integrante_habilitado`,
   * `rol_en_torneo = 'player'`) de alguno de los dos equipos.
   */
  jugadorDelPartidoPerfilId: z.string().uuid().nullable().optional(),
  /**
   * Sólo en un partido de **llave** que terminó empatado: cómo se
   * definió. Los dos juntos y distintos; en cualquier otro partido no
   * van (ver más abajo).
   */
  penalesLocal: z.number().int().min(0).max(GOLES_MAXIMOS_POR_EQUIPO).optional(),
  penalesVisitante: z.number().int().min(0).max(GOLES_MAXIMOS_POR_EQUIPO).optional(),
});
export type CargarResultadoInput = z.infer<typeof esquemaEntrada>;

export interface CargarResultadoResultado {
  estado: 'played';
  estadoResultado: 'loaded' | 'confirmed';
  golesLocal: number;
  golesVisitante: number;
  penalesLocal: number | null;
  penalesVisitante: number | null;
  version: number;
}

interface FilaPartido {
  torneo_id: string;
  grupo_id: string | null;
  equipo_local_id: string;
  equipo_visitante_id: string;
  estado: string;
  estado_resultado: string;
  solo_organizador_carga_resultados: boolean;
  goles_local: number | null;
  goles_visitante: number | null;
  penales_local: number | null;
  penales_visitante: number | null;
  version: number;
  torneo_estado: string;
  tipo_fase: 'league' | 'knockout';
  puntos_victoria: number;
  puntos_empate: number;
  puntos_derrota: number;
}

/**
 * Si quien mira habla por alguno de los dos equipos del partido, a los
 * efectos de cargar el resultado.
 *
 * **Capitán o Delegado**, no sólo capitán. UC-31 y UC-34 nombran a los
 * dos desde siempre, y el producto ya los trataba como uno solo en
 * todos lados menos acá: este mismo servicio le **notifica** a capitán
 * y delegado que hay un resultado por responder (`_notificarCambio`),
 * y `_rival.ts` acepta a los dos para confirmarlo u objetarlo. O sea
 * que a un delegado se le avisaba del partido, podía discutir el
 * resultado… y no podía cargarlo. En un equipo amateur, además, el
 * delegado suele ser justo el que está con el teléfono en la mano.
 *
 * Se exporta porque `obtenerPartido` tiene que decidir si **muestra** el
 * formulario de carga con el mismo criterio con el que este servicio
 * decide si lo **acepta**. Con dos copias, la pantalla ofrece lo que la
 * API rechaza, o esconde lo que aceptaría.
 */
export async function puedeCargarPorAlgunEquipo(
  contexto: Contexto,
  equipoLocalId: string,
  equipoVisitanteId: string,
): Promise<boolean> {
  if (!contexto.usuarioId) return false;
  const pool = obtenerPool();
  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM perfil_deportivo WHERE usuario_id = $1',
    [contexto.usuarioId],
  );
  const perfilId = rows[0]?.id;
  if (!perfilId) return false;

  const [rolesLocal, rolesVisitante] = await Promise.all([
    obtenerRolesEnEquipo(perfilId, equipoLocalId),
    obtenerRolesEnEquipo(perfilId, equipoVisitanteId),
  ]);
  return [...rolesLocal, ...rolesVisitante].some((rol) =>
    ROLES_QUE_HABLAN_POR_EL_EQUIPO.includes(rol),
  );
}

export const cargarResultado: Servicio<CargarResultadoInput, CargarResultadoResultado> = async (
  input,
  contexto,
) => {
  const datos = validarEntrada(esquemaEntrada, input);
  const pool = obtenerPool();

  const { rows } = await pool.query<FilaPartido>(
    `SELECT p.torneo_id, p.grupo_id, p.equipo_local_id, p.equipo_visitante_id, p.estado,
            p.goles_local, p.goles_visitante, p.penales_local, p.penales_visitante,
            p.version, p.estado_resultado,
            t.estado AS torneo_estado, t.puntos_victoria, t.puntos_empate, t.puntos_derrota,
            t.solo_organizador_carga_resultados, f.tipo_fase
     FROM partido p
     JOIN torneo t ON t.id = p.torneo_id
     JOIN fase f ON f.id = p.fase_id
     WHERE p.id = $1`,
    [datos.partidoId],
  );
  const partido = rows[0];
  if (!partido) throw crearError('NO_ENCONTRADO');

  let estadoResultado: 'loaded' | 'confirmed';
  try {
    await verificarPermisoTorneo(contexto, partido.torneo_id, 'cargar_resultados');
    estadoResultado = 'confirmed';
  } catch (error) {
    if (!esErrorDeAplicacion(error) || error.codigo !== 'SIN_PERMISO') throw error;
    const hablaPorUnEquipo = await puedeCargarPorAlgunEquipo(
      contexto,
      partido.equipo_local_id,
      partido.equipo_visitante_id,
    );
    if (!hablaPorUnEquipo) throw error;
    // `solo_organizador_carga_resultados` (`06`, D-07b) es una regla que
    // el organizador podía configurar desde el alta del torneo y que
    // **nadie leía**: el parámetro existía en la tabla, viajaba por
    // `crearTorneo` y `actualizarTorneo`, se copiaba al crear una
    // división… y no cambiaba nada. Un capitán cargaba igual.
    //
    // El error es propio y no `SIN_PERMISO` porque no le falta un rol a
    // esta persona: en el torneo de al lado, con el mismo rol, sí puede.
    if (partido.solo_organizador_carga_resultados) {
      throw crearError('SOLO_ORGANIZADOR_CARGA_RESULTADOS');
    }
    estadoResultado = 'loaded';
  }

  // Un resultado objetado no se puede volver a cargar desde el equipo
  // (T29): la objeción existe para que la resuelva el organizador, y
  // dejar que un capitán la pase por encima recargando la vaciaría de
  // sentido. Además quedaría el partido de vuelta en `loaded` con la
  // objeción abierta: ni el plazo ni el rival lo confirmarían nunca.
  //
  // El organizador sí puede: su carga *es* la resolución, y cierra la
  // objeción como aceptada más abajo, en la misma transacción.
  if (estadoResultado === 'loaded' && partido.estado_resultado === 'disputed') {
    throw crearError('RESULTADO_CON_OBJECION_ABIERTA');
  }

  // Un equipo carga sólo mientras el partido **espera** resultado: es el
  // mismo criterio con el que `obtenerPartido` decide si le muestra el
  // formulario. El servicio no lo repetía, y por API un capitán podía
  // recargar un resultado que el organizador ya había confirmado —el
  // partido volvía a `loaded` y la tabla cambiaba— o pisar el que cargó
  // el rival en vez de confirmarlo u objetarlo (T29). Con eso la objeción
  // dejaba de tener sentido: ¿para qué objetar si se puede sobrescribir?
  //
  // Corregir un resultado ya cargado es del organizador (T15); el rival
  // tiene su camino propio, que es responder.
  if (estadoResultado === 'loaded' && !ESTADOS_QUE_ESPERAN_RESULTADO.has(partido.estado)) {
    throw crearError('RESULTADO_YA_CARGADO');
  }

  if (datos.version !== partido.version) {
    throw crearError('CONFLICTO_DE_VERSION', {
      version: partido.version,
      golesLocal: partido.goles_local,
      golesVisitante: partido.goles_visitante,
      estado: partido.estado,
    });
  }

  if (partido.torneo_estado !== 'in_progress') throw crearError('TORNEO_NO_EN_CURSO');
  if (partido.estado === 'cancelled') {
    throw crearError('DATOS_INVALIDOS', [
      { campo: 'partidoId', problema: 'Un partido cancelado no puede tener un resultado cargado.' },
    ]);
  }

  // Penales (eliminación directa). En una llave un empate no define
  // nada: sin esto se cargaba un 1 a 1 en una semifinal y la final no se
  // podía generar nunca (`generarFixture`). Se piden **sólo** ahí; en
  // cualquier otro partido sobran, y aceptarlos dejaría un dato que
  // ninguna pantalla sabe explicar.
  const traePenales = datos.penalesLocal !== undefined || datos.penalesVisitante !== undefined;
  const esLlaveEmpatada =
    partido.tipo_fase === 'knockout' && datos.golesLocal === datos.golesVisitante;
  if (esLlaveEmpatada) {
    if (datos.penalesLocal === undefined || datos.penalesVisitante === undefined) {
      throw crearError('LLAVE_EMPATADA_SIN_DEFINICION');
    }
    if (datos.penalesLocal === datos.penalesVisitante) {
      throw crearError('DATOS_INVALIDOS', [
        { campo: 'penalesLocal', problema: 'Los penales no pueden terminar empatados.' },
      ]);
    }
  } else if (traePenales) {
    throw crearError('DATOS_INVALIDOS', [
      {
        campo: 'penalesLocal',
        problema: 'Los penales sólo se cargan en un partido de eliminación que terminó empatado.',
      },
    ]);
  }
  const penalesLocal = esLlaveEmpatada ? datos.penalesLocal! : null;
  const penalesVisitante = esLlaveEmpatada ? datos.penalesVisitante! : null;

  const equiposDelPartido = new Set([partido.equipo_local_id, partido.equipo_visitante_id]);
  if (datos.eventos && datos.eventos.length > 0) {
    const perfilIds = [...new Set(datos.eventos.map((evento) => evento.perfilId))];
    const { rows: elegibles } = await pool.query<{
      perfil_id: string;
      equipo_id: string;
      rol_en_torneo: 'player' | 'coach' | 'delegate';
    }>(
      `SELECT perfil_id, equipo_id, rol_en_torneo FROM integrante_habilitado
       WHERE torneo_id = $1 AND equipo_id = ANY($2) AND perfil_id = ANY($3) AND estado = 'eligible'`,
      [partido.torneo_id, [...equiposDelPartido], perfilIds],
    );
    const rolPorClave = new Map(
      elegibles.map((fila) => [`${fila.equipo_id}:${fila.perfil_id}`, fila.rol_en_torneo]),
    );

    for (const evento of datos.eventos) {
      if (!equiposDelPartido.has(evento.equipoId)) {
        throw crearError('DATOS_INVALIDOS', [
          { campo: 'eventos', problema: 'El equipo indicado no juega este partido.' },
        ]);
      }
      const rol = rolPorClave.get(`${evento.equipoId}:${evento.perfilId}`);
      if (!rol) {
        throw crearError('DATOS_INVALIDOS', [
          {
            campo: 'eventos',
            problema:
              'Solo se puede acreditar un evento a alguien habilitado en la lista de buena fe de este torneo.',
          },
        ]);
      }
      const esGol = evento.tipoEvento === 'goal' || evento.tipoEvento === 'own_goal';
      if (esGol && rol !== 'player') {
        throw crearError('DATOS_INVALIDOS', [
          { campo: 'eventos', problema: 'Los goles solo se acreditan a jugadores.' },
        ]);
      }
      if (!esGol && rol !== 'player' && rol !== 'coach') {
        throw crearError('DATOS_INVALIDOS', [
          {
            campo: 'eventos',
            problema: 'Las tarjetas se acreditan a jugadores o al cuerpo técnico.',
          },
        ]);
      }
    }
  }

  if (datos.alineaciones !== undefined && datos.alineaciones.length > 0) {
    const perfilIds = [...new Set(datos.alineaciones.map((jugador) => jugador.perfilId))];
    const { rows: elegibles } = await pool.query<{
      perfil_id: string;
      equipo_id: string;
      rol_en_torneo: 'player' | 'coach' | 'delegate';
    }>(
      `SELECT perfil_id, equipo_id, rol_en_torneo FROM integrante_habilitado
       WHERE torneo_id = $1 AND equipo_id = ANY($2) AND perfil_id = ANY($3) AND estado = 'eligible'`,
      [partido.torneo_id, [...equiposDelPartido], perfilIds],
    );
    const rolPorClave = new Map(
      elegibles.map((fila) => [`${fila.equipo_id}:${fila.perfil_id}`, fila.rol_en_torneo]),
    );

    const vistos = new Set<string>();
    for (const jugador of datos.alineaciones) {
      if (!equiposDelPartido.has(jugador.equipoId)) {
        throw crearError('DATOS_INVALIDOS', [
          { campo: 'alineaciones', problema: 'El equipo indicado no juega este partido.' },
        ]);
      }
      // La clave de la tabla ya lo impediría, pero un error de
      // restricción en medio de la transacción se lee como un 500: acá
      // se dice qué pasó.
      if (vistos.has(jugador.perfilId)) {
        throw crearError('DATOS_INVALIDOS', [
          {
            campo: 'alineaciones',
            problema: 'Una misma persona no puede estar dos veces en la alineación de un partido.',
          },
        ]);
      }
      vistos.add(jugador.perfilId);

      // Solo jugadores: el DT y la delegada están en la lista de buena
      // fe pero no entran a la cancha, y contarles un partido jugado
      // sería mentirle al historial.
      if (rolPorClave.get(`${jugador.equipoId}:${jugador.perfilId}`) !== 'player') {
        throw crearError('DATOS_INVALIDOS', [
          {
            campo: 'alineaciones',
            problema:
              'Solo puede jugar quien esté habilitado como jugador en la lista de buena fe de ese equipo.',
          },
        ]);
      }
    }
  }

  if (datos.jugadorDelPartidoPerfilId) {
    const { rows: elegible } = await pool.query<{ rol_en_torneo: 'player' | 'coach' | 'delegate' }>(
      `SELECT rol_en_torneo FROM integrante_habilitado
       WHERE torneo_id = $1 AND equipo_id = ANY($2) AND perfil_id = $3 AND estado = 'eligible'`,
      [partido.torneo_id, [...equiposDelPartido], datos.jugadorDelPartidoPerfilId],
    );
    if (elegible[0]?.rol_en_torneo !== 'player') {
      throw crearError('DATOS_INVALIDOS', [
        {
          campo: 'jugadorDelPartidoPerfilId',
          problema:
            'Solo se puede elegir a un jugador habilitado en la lista de buena fe de alguno de los dos equipos.',
        },
      ]);
    }
  }

  const cliente = await pool.connect();
  let nuevaVersion: number;
  try {
    await cliente.query('BEGIN');

    const asignaciones = [
      'goles_local = $2',
      'goles_visitante = $3',
      "estado = 'played'",
      'estado_resultado = $4',
      'cargado_por_usuario_id = $5',
      // Siempre se escriben: corregir un 1 a 1 a un 2 a 1 tiene que
      // borrar los penales que ya no corresponden.
      'penales_local = $6',
      'penales_visitante = $7',
      'fecha_carga_resultado = now()',
      'version = version + 1',
    ];
    const valoresUpdate: unknown[] = [
      datos.partidoId,
      datos.golesLocal,
      datos.golesVisitante,
      estadoResultado,
      contexto.usuarioId,
      penalesLocal,
      penalesVisitante,
    ];
    if (datos.jugadorDelPartidoPerfilId !== undefined) {
      valoresUpdate.push(datos.jugadorDelPartidoPerfilId);
      asignaciones.push(`jugador_del_partido_perfil_id = $${valoresUpdate.length}`);
    }
    valoresUpdate.push(datos.version);

    const { rows: actualizadas } = await cliente.query<{ version: number }>(
      `UPDATE partido
       SET ${asignaciones.join(', ')}
       WHERE id = $1 AND version = $${valoresUpdate.length}
       RETURNING version`,
      valoresUpdate,
    );
    if (actualizadas.length === 0) {
      // Alguien más ganó la carrera entre la lectura de arriba y este
      // UPDATE: mismo error que el chequeo previo, con el detalle que
      // ya se tenía a mano (no hace falta releer para informarlo).
      throw crearError('CONFLICTO_DE_VERSION', {
        version: partido.version,
        golesLocal: partido.goles_local,
        golesVisitante: partido.goles_visitante,
        estado: partido.estado,
      });
    }
    nuevaVersion = actualizadas[0]!.version;

    // `05` §5: una corrección es visible y trazable. Si el partido ya
    // tenía resultado y cambia el marcador (o los penales), queda el
    // antes y el después, quién y cuándo. Volver a guardar el mismo
    // marcador —por ejemplo, para sumar goleadores— no es una corrección.
    const eraUnResultado =
      partido.estado === 'played' &&
      partido.goles_local !== null &&
      partido.goles_visitante !== null;
    const cambioElMarcador =
      partido.goles_local !== datos.golesLocal ||
      partido.goles_visitante !== datos.golesVisitante ||
      partido.penales_local !== penalesLocal ||
      partido.penales_visitante !== penalesVisitante;
    if (eraUnResultado && cambioElMarcador) {
      await cliente.query(
        `INSERT INTO correccion_resultado
           (partido_id, goles_local_anterior, goles_visitante_anterior,
            penales_local_anterior, penales_visitante_anterior,
            goles_local_nuevo, goles_visitante_nuevo, penales_local_nuevo, penales_visitante_nuevo,
            corregido_por_usuario_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          datos.partidoId,
          partido.goles_local,
          partido.goles_visitante,
          partido.penales_local,
          partido.penales_visitante,
          datos.golesLocal,
          datos.golesVisitante,
          penalesLocal,
          penalesVisitante,
          contexto.usuarioId,
        ],
      );
    }

    // La otra salida de una objeción (T29): si el organizador corrige
    // un resultado objetado, esa corrección **es** la resolución. Se
    // cierra acá adentro y no en un servicio aparte porque un partido
    // con el resultado ya corregido y la objeción todavía abierta
    // quedaría trabado — ni el plazo ni el rival lo confirman (`06`,
    // D-60), y el organizador creería que ya lo resolvió.
    //
    // Sin objeción abierta esto no hace nada: cero filas, cero costo.
    if (estadoResultado === 'confirmed') {
      await cliente.query(
        `UPDATE disputa_resultado
         SET estado = 'upheld',
             resolucion = 'El organizador corrigió el resultado.',
             resuelta_por_usuario_id = $2
         WHERE partido_id = $1 AND estado = 'open'`,
        [datos.partidoId, contexto.usuarioId],
      );
    }

    if (partido.grupo_id) {
      await aplicarResultadoAPosicion(
        cliente,
        partido.grupo_id,
        partido.equipo_local_id,
        partido.equipo_visitante_id,
        datos.golesLocal,
        datos.golesVisitante,
        partido.goles_local,
        partido.goles_visitante,
        {
          puntosVictoria: partido.puntos_victoria,
          puntosEmpate: partido.puntos_empate,
          puntosDerrota: partido.puntos_derrota,
        },
      );
    }

    // Los dos bloques de abajo —planilla y alineación— acumulan sobre
    // el **mismo** mapa de diferencias, y recién después se escribe una
    // vez en `estadistica_jugador`. Con un `UPSERT` por bloque, cargar
    // goles y alineación en el mismo movimiento tocaría la misma fila
    // dos veces, sumando bien pero escribiendo de más y dejando dos
    // `ultima_actualizacion` para un solo hecho.
    const deltas = new Map<string, DeltaDeEstadistica>();
    const deltaDe = (perfilId: string, equipoId: string): DeltaDeEstadistica => {
      const clave = `${equipoId}:${perfilId}`;
      const acumulado = deltas.get(clave) ?? {
        perfilId,
        equipoId,
        partidos: 0,
        goles: 0,
        amarillas: 0,
        rojas: 0,
      };
      deltas.set(clave, acumulado);
      return acumulado;
    };

    if (datos.eventos !== undefined) {
      const { rows: previos } = await cliente.query<{
        perfil_id: string;
        equipo_id: string;
        tipo_evento: TipoEvento;
      }>('SELECT perfil_id, equipo_id, tipo_evento FROM evento_partido WHERE partido_id = $1', [
        datos.partidoId,
      ]);

      const aplicarDelta = (
        perfilId: string,
        equipoId: string,
        tipoEvento: TipoEvento,
        signo: 1 | -1,
      ) => {
        const acumulado = deltaDe(perfilId, equipoId);
        if (tipoEvento === 'goal') acumulado.goles += signo;
        if (tipoEvento === 'yellow_card') acumulado.amarillas += signo;
        if (tipoEvento === 'red_card') acumulado.rojas += signo;
      };
      for (const previo of previos)
        aplicarDelta(previo.perfil_id, previo.equipo_id, previo.tipo_evento, -1);
      for (const evento of datos.eventos)
        aplicarDelta(evento.perfilId, evento.equipoId, evento.tipoEvento, 1);

      await cliente.query('DELETE FROM evento_partido WHERE partido_id = $1', [datos.partidoId]);

      for (const evento of datos.eventos) {
        await cliente.query(
          `INSERT INTO evento_partido (partido_id, perfil_id, equipo_id, tipo_evento, minuto, registrado_por_usuario_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            datos.partidoId,
            evento.perfilId,
            evento.equipoId,
            evento.tipoEvento,
            evento.minuto ?? null,
            contexto.usuarioId,
          ],
        );
      }
    }

    // La alineación, con la misma regla que la planilla: sin mandarla no
    // se toca, mandándola (aunque sea vacía) reemplaza la anterior
    // entera. Es lo que hace que `partidos_jugados` exista de verdad.
    if (datos.alineaciones !== undefined) {
      const { rows: previas } = await cliente.query<{ perfil_id: string; equipo_id: string }>(
        'SELECT perfil_id, equipo_id FROM alineacion_partido WHERE partido_id = $1',
        [datos.partidoId],
      );
      for (const previa of previas) deltaDe(previa.perfil_id, previa.equipo_id).partidos -= 1;
      for (const jugador of datos.alineaciones)
        deltaDe(jugador.perfilId, jugador.equipoId).partidos += 1;

      await cliente.query('DELETE FROM alineacion_partido WHERE partido_id = $1', [
        datos.partidoId,
      ]);
      for (const jugador of datos.alineaciones) {
        await cliente.query(
          `INSERT INTO alineacion_partido (partido_id, equipo_id, perfil_id, fue_titular)
           VALUES ($1, $2, $3, $4)`,
          [datos.partidoId, jugador.equipoId, jugador.perfilId, jugador.fueTitular ?? true],
        );
      }
    }

    for (const delta of deltas.values()) {
      if (delta.partidos === 0 && delta.goles === 0 && delta.amarillas === 0 && delta.rojas === 0) {
        continue;
      }
      await cliente.query(
        `INSERT INTO estadistica_jugador (torneo_id, perfil_id, equipo_id, partidos_jugados, goles, tarjetas_amarillas, tarjetas_rojas)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (torneo_id, perfil_id, equipo_id) DO UPDATE SET
           partidos_jugados = estadistica_jugador.partidos_jugados + excluded.partidos_jugados,
           goles = estadistica_jugador.goles + excluded.goles,
           tarjetas_amarillas = estadistica_jugador.tarjetas_amarillas + excluded.tarjetas_amarillas,
           tarjetas_rojas = estadistica_jugador.tarjetas_rojas + excluded.tarjetas_rojas,
           ultima_actualizacion = now()`,
        [
          partido.torneo_id,
          delta.perfilId,
          delta.equipoId,
          delta.partidos,
          delta.goles,
          delta.amarillas,
          delta.rojas,
        ],
      );
    }

    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }

  invalidarCacheTorneo(partido.torneo_id);
  invalidarCacheEquipo(partido.equipo_local_id);
  invalidarCacheEquipo(partido.equipo_visitante_id);

  const { rows: gestores } = await pool.query<{ usuario_id: string | null }>(
    `SELECT pd.usuario_id
     FROM integrante_equipo ie
     JOIN perfil_deportivo pd ON pd.id = ie.perfil_id
     WHERE ie.equipo_id = ANY($1) AND ie.estado_vinculo = 'active' AND ie.rol_equipo IN ('captain', 'delegate')`,
    [[partido.equipo_local_id, partido.equipo_visitante_id]],
  );
  const usuarioIds = gestores.map((g) => g.usuario_id).filter((id): id is string => id !== null);

  await notificar(
    {
      tipo: estadoResultado === 'confirmed' ? 'result_published' : 'result_pending_confirmation',
      entidadOrigenTipo: 'partido',
      entidadOrigenId: datos.partidoId,
      destinatarios: {
        usuarioIds,
        seguidoresDe: [
          { tipoSeguido: 'tournament', entidadId: partido.torneo_id },
          { tipoSeguido: 'team', entidadId: partido.equipo_local_id },
          { tipoSeguido: 'team', entidadId: partido.equipo_visitante_id },
        ],
      },
    },
    contexto,
  );

  return {
    estado: 'played',
    estadoResultado,
    golesLocal: datos.golesLocal,
    golesVisitante: datos.golesVisitante,
    penalesLocal,
    penalesVisitante,
    version: nuevaVersion,
  };
};
