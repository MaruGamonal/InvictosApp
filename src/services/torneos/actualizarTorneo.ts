import { z } from 'zod';
import type { Servicio } from '@/lib/servicio';
import { obtenerPool } from '@/db/cliente';
import { crearError } from '@/lib/errores';
import { validarEntrada } from '@/lib/validacion';
import { verificarPermisoTorneo } from '@/lib/permisos';
import { verificarOrdenDeFechas } from './_fechas';
import { invalidarCacheTorneo } from '@/lib/cache';
import { notificarCambioDeTorneo } from './_notificarCambio';

/**
 * UC-19 — Actualizar la configuración de un torneo. El cupo **no puede
 * bajarse** por debajo de la cantidad de equipos ya aprobados (`06`,
 * A-04, confirmado en D-68).
 *
 * De los cinco campos que disparan notificación al modificar un torneo
 * **publicado** (`06`, D-22b: fecha de inicio, sede, formato, cupo y
 * reglamento), este servicio toca tres —`direccion` hace de "sede" del
 * torneo, ya que no hay un `sede_id` a nivel torneo—; formato es de
 * `definirFormato` y reglamento es de T11. `04`, 4.12 no tiene un tipo
 * de notificación propio para estos cambios de configuración —solo
 * `tournament_rules_updated` para el reglamento (UC-51)—, así que se
 * reutiliza ese mismo tipo: es "cambió algo importante de tu torneo",
 * no exclusivamente el reglamento. El resto de los campos se guarda en
 * silencio. No notifica si el torneo sigue en `draft`: ahí no hay a
 * quién avisarle todavía.
 */

const CRITERIOS_DESEMPATE_VALIDOS = ['goal_difference', 'goals_for', 'head_to_head'] as const;

const esquemaEntrada = z.object({
  torneoId: z.string().uuid(),
  nombre: z.string().trim().min(1).optional(),
  descripcion: z.string().trim().optional(),
  /** Portada real del torneo — `null` la quita, sin tocarla se deja como está. */
  imagenUrl: z.string().url().nullable().optional(),
  categoriaEdad: z
    .enum(['open', 'u13', 'u15', 'u17', 'u20', 'veterans_35', 'veterans_45'])
    .optional(),
  direccion: z.string().trim().optional(),
  latitud: z.number().min(-90).max(90).optional(),
  longitud: z.number().min(-180).max(180).optional(),
  costoInscripcion: z.number().nonnegative().optional(),
  costoPlanilla: z.number().nonnegative().optional(),
  cupoEquipos: z.number().int().positive().optional(),
  minJugadoresLista: z.number().int().positive().optional(),
  maxJugadoresLista: z.number().int().positive().optional(),
  puntosVictoria: z.number().int().nonnegative().optional(),
  puntosEmpate: z.number().int().nonnegative().optional(),
  puntosDerrota: z.number().int().nonnegative().optional(),
  criteriosDesempate: z.array(z.enum(CRITERIOS_DESEMPATE_VALIDOS)).min(1).optional(),
  fechaInicioEstimada: z.string().datetime().optional(),
  fechaFinEstimada: z.string().datetime().optional(),
  jugadorUnicoPorEquipo: z.boolean().optional(),
  soloOrganizadorCargaResultados: z.boolean().optional(),
  partidosPendientesPorAbandono: z.enum(['ganados_por_rival', 'anulados']).optional(),
  golesWalkoverGanador: z.number().int().nonnegative().optional(),
  golesWalkoverPerdedor: z.number().int().nonnegative().optional(),
  fechaCierreListaBuenaFe: z.string().datetime().optional(),
});

export type ActualizarTorneoInput = z.infer<typeof esquemaEntrada>;

const CAMPOS: Array<[keyof ActualizarTorneoInput, string]> = [
  ['nombre', 'nombre'],
  ['descripcion', 'descripcion'],
  ['imagenUrl', 'imagen_url'],
  ['categoriaEdad', 'categoria_edad'],
  ['direccion', 'direccion'],
  ['latitud', 'latitud'],
  ['longitud', 'longitud'],
  ['costoInscripcion', 'costo_inscripcion'],
  ['costoPlanilla', 'costo_planilla'],
  ['cupoEquipos', 'cupo_equipos'],
  ['minJugadoresLista', 'min_jugadores_lista'],
  ['maxJugadoresLista', 'max_jugadores_lista'],
  ['puntosVictoria', 'puntos_victoria'],
  ['puntosEmpate', 'puntos_empate'],
  ['puntosDerrota', 'puntos_derrota'],
  ['fechaInicioEstimada', 'fecha_inicio_estimada'],
  ['fechaFinEstimada', 'fecha_fin_estimada'],
  ['jugadorUnicoPorEquipo', 'jugador_unico_por_equipo'],
  ['soloOrganizadorCargaResultados', 'solo_organizador_carga_resultados'],
  ['partidosPendientesPorAbandono', 'partidos_pendientes_por_abandono'],
  ['golesWalkoverGanador', 'goles_walkover_ganador'],
  ['golesWalkoverPerdedor', 'goles_walkover_perdedor'],
  ['fechaCierreListaBuenaFe', 'fecha_cierre_lista_buena_fe'],
];

export const actualizarTorneo: Servicio<ActualizarTorneoInput, { id: string }> = async (
  input,
  contexto,
) => {
  const datos = validarEntrada(esquemaEntrada, input);
  await verificarPermisoTorneo(contexto, datos.torneoId, 'configurar_torneo');

  const pool = obtenerPool();

  const { rows: torneoActual } = await pool.query<{
    estado: string;
    fecha_inicio_estimada: Date | null;
    fecha_fin_estimada: Date | null;
    direccion: string | null;
    cupo_equipos: number | null;
  }>(
    `SELECT estado, fecha_inicio_estimada, fecha_fin_estimada, direccion, cupo_equipos
     FROM torneo WHERE id = $1`,
    [datos.torneoId],
  );
  if (!torneoActual[0]) throw crearError('NO_ENCONTRADO');
  const estaPublicado = torneoActual[0].estado !== 'draft';

  // El par efectivo: puede venir una sola de las dos fechas, y la que
  // falta es la que ya está guardada.
  verificarOrdenDeFechas(
    datos.fechaInicioEstimada ?? torneoActual[0].fecha_inicio_estimada,
    datos.fechaFinEstimada ?? torneoActual[0].fecha_fin_estimada,
  );

  if (datos.cupoEquipos !== undefined) {
    const { rows } = await pool.query<{ count: string }>(
      `SELECT count(*) FROM inscripcion WHERE torneo_id = $1 AND estado = 'approved'`,
      [datos.torneoId],
    );
    const aprobados = Number(rows[0]!.count);
    if (datos.cupoEquipos < aprobados) throw crearError('CUPO_MENOR_A_INSCRIPTOS');
  }

  const asignaciones: string[] = [];
  const valores: unknown[] = [];
  for (const [campoEntrada, columna] of CAMPOS) {
    const valor = datos[campoEntrada];
    if (valor !== undefined) {
      // `criteriosDesempate` no está en CAMPOS: va en jsonb y se arma
      // aparte, abajo. Acá había un ternario que lo contemplaba y que
      // no se podía ejecutar nunca.
      valores.push(valor);
      asignaciones.push(`${columna} = $${valores.length}`);
    }
  }
  if (datos.criteriosDesempate !== undefined) {
    valores.push(JSON.stringify(datos.criteriosDesempate));
    asignaciones.push(`criterios_desempate = $${valores.length}`);
  }

  if (asignaciones.length === 0) {
    throw crearError('DATOS_INVALIDOS', [
      { campo: '(ninguno)', problema: 'No se envió ningún dato para actualizar.' },
    ]);
  }

  asignaciones.push('version = version + 1');
  valores.push(datos.torneoId);
  const { rowCount } = await pool.query(
    `UPDATE torneo SET ${asignaciones.join(', ')} WHERE id = $${valores.length}`,
    valores,
  );
  if (rowCount === 0) throw crearError('NO_ENCONTRADO');

  // Notifica si alguno de los campos de D-22b **cambió**, no si vino en
  // el pedido: el formulario de edición los manda siempre, y antes
  // corregir sólo la descripción le avisaba a todos los inscriptos y
  // seguidores (T10: "cuando se le cambia la descripción, entonces se
  // guarda sin notificar").
  const anterior = torneoActual[0];
  const cambioLaFecha =
    datos.fechaInicioEstimada !== undefined &&
    new Date(datos.fechaInicioEstimada).getTime() !==
      (anterior.fecha_inicio_estimada?.getTime() ?? null);
  const cambioLaSede =
    datos.direccion !== undefined && datos.direccion.trim() !== (anterior.direccion ?? '').trim();
  const cambioElCupo =
    datos.cupoEquipos !== undefined && datos.cupoEquipos !== anterior.cupo_equipos;
  const tocaCampoRelevante = cambioLaFecha || cambioLaSede || cambioElCupo;
  if (estaPublicado && tocaCampoRelevante) {
    await notificarCambioDeTorneo(datos.torneoId, 'tournament_rules_updated', contexto);
  }

  invalidarCacheTorneo(datos.torneoId);

  return { id: datos.torneoId };
};
