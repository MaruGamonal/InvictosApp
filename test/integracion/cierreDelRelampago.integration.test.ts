import { describe, expect, it } from 'vitest';
import { obtenerPool } from '@/db/cliente';
import { cargarResultado } from '@/services/competencia/cargarResultado';
import { avanzarEstado } from '@/services/torneos/avanzarEstado';
import { crearTorneoDePrueba, generarYConfirmarFixture, inscribirEquipos } from './_escenarios';

/**
 * `06` D-100 / `11` T29, criterio 6: en un relámpago, los resultados
 * cargados por un capitán y todavía sin respuesta **se confirman al
 * finalizar el torneo**, no a las 72 horas ni con la próxima corrida de
 * la tarea horaria.
 */

async function torneoConResultadoDeCapitan(opciones: { relampago: boolean }) {
  const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 4 });
  const pool = obtenerPool();
  if (opciones.relampago) {
    // Inicio y fin el mismo día: `single_day` (`04` 5.4).
    await pool.query(`UPDATE torneo SET fecha_fin_estimada = fecha_inicio_estimada WHERE id = $1`, [
      escenario.torneoId,
    ]);
  } else {
    await pool.query(
      `UPDATE torneo SET fecha_fin_estimada = fecha_inicio_estimada + interval '60 days' WHERE id = $1`,
      [escenario.torneoId],
    );
  }
  const equipos = await inscribirEquipos(escenario, 4);
  await generarYConfirmarFixture(escenario);

  const { rows } = await pool.query<{ id: string; version: number; equipo_local_id: string }>(
    'SELECT id, version, equipo_local_id FROM partido WHERE torneo_id = $1 LIMIT 1',
    [escenario.torneoId],
  );
  const partido = rows[0]!;
  const capitanLocal = equipos.find((e) => e.equipoId === partido.equipo_local_id)!.capitan;
  await cargarResultado(
    { partidoId: partido.id, version: partido.version, golesLocal: 2, golesVisitante: 0 },
    capitanLocal.contexto,
  );

  return { escenario, partidoId: partido.id };
}

async function estadoResultado(partidoId: string): Promise<string> {
  const { rows } = await obtenerPool().query<{ estado_resultado: string }>(
    'SELECT estado_resultado FROM partido WHERE id = $1',
    [partidoId],
  );
  return rows[0]!.estado_resultado;
}

describe('cierre de un relámpago (D-100)', () => {
  it('al finalizar, lo que cargó un capitán y nadie respondió queda confirmado', async () => {
    const { escenario, partidoId } = await torneoConResultadoDeCapitan({ relampago: true });
    expect(await estadoResultado(partidoId)).toBe('loaded');

    await avanzarEstado(
      { torneoId: escenario.torneoId, estadoDestino: 'finished' },
      escenario.titular.contexto,
    );

    expect(await estadoResultado(partidoId)).toBe('confirmed');
  });

  it('en una liga larga no: sigue esperando su plazo de 72 horas', async () => {
    const { escenario, partidoId } = await torneoConResultadoDeCapitan({ relampago: false });

    await avanzarEstado(
      { torneoId: escenario.torneoId, estadoDestino: 'finished' },
      escenario.titular.contexto,
    );

    expect(await estadoResultado(partidoId)).toBe('loaded');
  });
});
