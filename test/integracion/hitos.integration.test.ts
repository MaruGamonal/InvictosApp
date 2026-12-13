import { describe, expect, it } from 'vitest';
import { obtenerPool } from '@/db/cliente';
import { CONTEXTO_PUBLICO } from '@/lib/contexto';
import { cargarResultado } from '@/services/competencia/cargarResultado';
import { confirmarPlantel } from '@/services/inscripciones/confirmarPlantel';
import { listarHitos } from '@/services/hitos/listarHitos';
import { recalcularHitosPendientes } from '@/services/hitos/recalcularHitos';
import { listarNotificaciones } from '@/services/notificaciones/listarNotificaciones';
import { crearTorneoDePrueba, inscribirEquipos, generarYConfirmarFixture } from './_escenarios';

/**
 * Hitos (gamificación, etapa 3) contra Postgres real: que el recálculo
 * después de un resultado los cree, los avise una sola vez por persona,
 * y los rehaga cuando el resultado se corrige.
 */

async function primerPartidoDe(torneoId: string, equipoId: string) {
  const { rows } = await obtenerPool().query<{ id: string; version: number; es_local: boolean }>(
    `SELECT id, version, equipo_local_id = $2 AS es_local FROM partido
     WHERE torneo_id = $1 AND (equipo_local_id = $2 OR equipo_visitante_id = $2)
     ORDER BY numero_fecha ASC LIMIT 1`,
    [torneoId, equipoId],
  );
  return rows[0]!;
}

async function versionDe(partidoId: string): Promise<number> {
  const { rows } = await obtenerPool().query<{ version: number }>(
    'SELECT version FROM partido WHERE id = $1',
    [partidoId],
  );
  return rows[0]!.version;
}

describe('los hitos', () => {
  it('un hat-trick confirmado da sus hitos, avisa uno solo y se rehace si se corrige', async () => {
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 4 });
    const [primero] = await inscribirEquipos(escenario, 4);
    await generarYConfirmarFixture(escenario);
    const capitan = primero!.capitan;
    const partido = await primerPartidoDe(escenario.torneoId, primero!.equipoId);
    await confirmarPlantel(
      {
        torneoId: escenario.torneoId,
        equipoId: primero!.equipoId,
        integrantes: [{ perfilId: capitan.perfilId, rolEnTorneo: 'player' }],
      },
      capitan.contexto,
    );

    const gol = {
      perfilId: capitan.perfilId,
      equipoId: primero!.equipoId,
      tipoEvento: 'goal' as const,
    };
    // Lo carga el organizador: queda confirmado de una.
    await cargarResultado(
      {
        partidoId: partido.id,
        version: partido.version,
        golesLocal: partido.es_local ? 3 : 0,
        golesVisitante: partido.es_local ? 0 : 3,
        eventos: [gol, gol, gol],
      },
      escenario.titular.contexto,
    );

    const delJugador = await listarHitos({ perfilId: capitan.perfilId }, CONTEXTO_PUBLICO);
    expect(delJugador.map((h) => h.tipo).sort()).toEqual(['hat_trick', 'primer_gol']);
    expect(delJugador.every((h) => h.partidoId === partido.id)).toBe(true);
    expect(delJugador[0]!.torneoNombre).toBeTruthy();

    const delEquipo = await listarHitos({ equipoId: primero!.equipoId }, CONTEXTO_PUBLICO);
    expect(delEquipo.map((h) => h.tipo).sort()).toEqual(['primer_partido', 'primer_triunfo']);

    // Un solo aviso para el capitán, el más importante de los cuatro.
    const { notificaciones } = await listarNotificaciones({}, capitan.contexto);
    const logros = notificaciones.filter((n) => n.tipo === 'milestone_reached');
    expect(logros).toHaveLength(1);
    expect(logros[0]!.detalle).toBe('Hiciste un hat-trick');
    expect(logros[0]!.hitoDueno).toEqual({ tipo: 'perfil', id: capitan.perfilId });

    // Se corrige: fue 1 a 0 y un solo gol. El hat-trick ya no existe.
    await cargarResultado(
      {
        partidoId: partido.id,
        version: await versionDe(partido.id),
        golesLocal: partido.es_local ? 1 : 0,
        golesVisitante: partido.es_local ? 0 : 1,
        eventos: [gol],
      },
      escenario.titular.contexto,
    );
    const corregidos = await listarHitos({ perfilId: capitan.perfilId }, CONTEXTO_PUBLICO);
    expect(corregidos.map((h) => h.tipo)).toEqual(['primer_gol']);
  });

  it('la tarea diaria completa los hitos sin avisar', async () => {
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 4 });
    const [primero] = await inscribirEquipos(escenario, 4);
    await generarYConfirmarFixture(escenario);
    const partido = await primerPartidoDe(escenario.torneoId, primero!.equipoId);
    await cargarResultado(
      {
        partidoId: partido.id,
        version: partido.version,
        golesLocal: 1,
        golesVisitante: 1,
        eventos: [],
      },
      escenario.titular.contexto,
    );
    // Como si el evento se hubiera perdido: se borran sus hitos.
    await obtenerPool().query('DELETE FROM hito WHERE equipo_id = $1', [primero!.equipoId]);
    await obtenerPool().query(
      `DELETE FROM recalculo_de_hitos WHERE dueno_tipo = 'equipo' AND dueno_id = $1`,
      [primero!.equipoId],
    );
    const antes = await listarNotificaciones({}, primero!.capitan.contexto);

    await recalcularHitosPendientes();

    const hitos = await listarHitos({ equipoId: primero!.equipoId }, CONTEXTO_PUBLICO);
    expect(hitos.map((h) => h.tipo)).toEqual(['primer_partido']);
    const despues = await listarNotificaciones({}, primero!.capitan.contexto);
    expect(despues.notificaciones).toHaveLength(antes.notificaciones.length);
  });
});
