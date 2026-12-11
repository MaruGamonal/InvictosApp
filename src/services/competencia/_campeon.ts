import type { obtenerPool } from '@/db/cliente';

type Pool = Pick<ReturnType<typeof obtenerPool>, 'query'>;

/**
 * Quién salió campeón de un torneo. Lo usan la ficha del torneo y los
 * hitos (`recalcularHitos.ts`): un solo criterio para los dos, así la
 * ficha y la insignia nunca dicen campeones distintos.
 *
 * Es la mejor aproximación posible con lo que ya existe: en
 * `knockout`/`groups_knockout` es quien ganó el último partido de la
 * última fase; en `league`, quien lidera la tabla de esa fase. Si algo
 * no cierra —última fase sin terminar, sin partidos, empate en la
 * cima— devuelve `null` en vez de arriesgar un campeón incorrecto: no
 * hay ningún criterio de desempate documentado para este caso puntual.
 */
export async function obtenerCampeonId(pool: Pool, torneoId: string): Promise<string | null> {
  const { rows: faseRows } = await pool.query<{ id: string; tipo_fase: 'league' | 'knockout' }>(
    'SELECT id, tipo_fase FROM fase WHERE torneo_id = $1 ORDER BY orden DESC LIMIT 1',
    [torneoId],
  );
  const ultimaFase = faseRows[0];
  if (!ultimaFase) return null;

  if (ultimaFase.tipo_fase === 'knockout') {
    const { rows: partidos } = await pool.query<{
      equipo_local_id: string;
      equipo_visitante_id: string;
      goles_local: number | null;
      goles_visitante: number | null;
    }>(
      `SELECT equipo_local_id, equipo_visitante_id, goles_local, goles_visitante
       FROM partido WHERE fase_id = $1 ORDER BY numero_fecha DESC LIMIT 1`,
      [ultimaFase.id],
    );
    const final = partidos[0];
    if (!final || final.goles_local === null || final.goles_visitante === null) return null;
    if (final.goles_local === final.goles_visitante) return null;
    return final.goles_local > final.goles_visitante
      ? final.equipo_local_id
      : final.equipo_visitante_id;
  }

  const { rows: lideres } = await pool.query<{
    equipo_id: string;
    puntos: number;
    ajuste_puntos: number;
  }>(
    `SELECT equipo_id, puntos, ajuste_puntos FROM posicion
     WHERE grupo_id IN (SELECT id FROM grupo WHERE fase_id = $1)
     ORDER BY (puntos + ajuste_puntos) DESC, diferencia_gol DESC, goles_favor DESC
     LIMIT 2`,
    [ultimaFase.id],
  );
  const primero = lideres[0];
  const segundo = lideres[1];
  if (!primero) return null;
  if (
    segundo &&
    segundo.puntos + segundo.ajuste_puntos === primero.puntos + primero.ajuste_puntos
  ) {
    return null;
  }
  return primero.equipo_id;
}
