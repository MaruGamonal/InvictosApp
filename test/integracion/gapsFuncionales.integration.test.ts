import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { obtenerPool } from '@/db/cliente';
import { cargarResultado } from '@/services/competencia/cargarResultado';
import { disputarResultado } from '@/services/competencia/disputarResultado';
import { crearEquipo } from '@/services/equipos/crearEquipo';
import { solicitarInscripcion } from '@/services/inscripciones/solicitarInscripcion';
import { avanzarEstado } from '@/services/torneos/avanzarEstado';
import { crearTorneo } from '@/services/torneos/crearTorneo';
import { definirFormato } from '@/services/torneos/definirFormato';
import { publicarTorneo } from '@/services/torneos/publicarTorneo';
import { agregarDivision } from '@/services/torneos/agregarDivision';
import {
  crearTorneoDePrueba,
  crearUsuarioDePrueba,
  generarYConfirmarFixture,
  inscribirEquipos,
} from './_escenarios';

/**
 * Gaps funcionales de la validación del 30/11/2026
 * (`docs/contexto/validacion-funcional-2026-11-30.md`).
 *
 * Cada prueba afirma lo que **dice la documentación** (`06`, `11`, `05`).
 * Las de los gaps ya resueltos son pruebas normales: quedan como
 * regresión. Los gaps 1 y 2 viven en `cargaDelCapitan` y
 * `llaveConPenales`.
 *
 * La única con `it.fails` es la **pregunta** D-51 × D-103: no es un gap
 * sino una decisión pendiente. El día que se decida que la división B
 * puede publicarse, esa prueba se pone en rojo: cambiarla a `it`.
 */

const pool = () => obtenerPool();

async function primerPartido(torneoId: string) {
  const { rows } = await pool().query<{
    id: string;
    equipo_local_id: string;
    equipo_visitante_id: string;
    version: number;
  }>(
    `SELECT id, equipo_local_id, equipo_visitante_id, version FROM partido
     WHERE torneo_id = $1 ORDER BY numero_fecha, id LIMIT 1`,
    [torneoId],
  );
  return rows[0]!;
}

async function ligaEnCurso() {
  const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 4 });
  const equipos = await inscribirEquipos(escenario, 4);
  await generarYConfirmarFixture(escenario);
  const partido = await primerPartido(escenario.torneoId);
  const capitanDe = (equipoId: string) => equipos.find((e) => e.equipoId === equipoId)!.capitan;
  return {
    escenario,
    partido,
    capitanLocal: capitanDe(partido.equipo_local_id),
    capitanVisitante: capitanDe(partido.equipo_visitante_id),
  };
}

describe('F-12 · D-95 — resultado cargado por el organizador', () => {
  it('[3] el equipo rival conserva la objeción durante 72 horas', async () => {
    const { escenario, partido, capitanVisitante } = await ligaEnCurso();
    await cargarResultado(
      { partidoId: partido.id, version: partido.version, golesLocal: 2, golesVisitante: 0 },
      escenario.titular.contexto,
    );

    const objecion = await disputarResultado(
      { partidoId: partido.id, motivo: 'El partido terminó 1 a 1, no 2 a 0.' },
      capitanVisitante.contexto,
    );
    expect(objecion.estadoResultado).toBe('disputed');
  });
});

describe('F-04 · D-51 — "un torneo publicado a la vez" para organizaciones sin verificar', () => {
  it('[4] después de finalizar su torneo, puede publicar el siguiente', async () => {
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 2 });
    await inscribirEquipos(escenario, 2);
    await generarYConfirmarFixture(escenario);
    await avanzarEstado(
      { torneoId: escenario.torneoId, estadoDestino: 'finished' },
      escenario.titular.contexto,
    );

    const siguiente = await crearTorneo(
      {
        organizacionId: escenario.organizacionId,
        nombre: `Segunda edición ${randomUUID()}`,
        modalidad: 'f5',
        categoriaGenero: 'mixed',
        ciudadId: escenario.ciudadId,
        direccion: 'Cancha de prueba 123',
        fechaInicioEstimada: new Date(Date.now() + 30 * 864e5).toISOString(),
        formato: 'league',
        cupoEquipos: 8,
      },
      escenario.titular.contexto,
    );
    await definirFormato({ torneoId: siguiente.id, formato: 'league' }, escenario.titular.contexto);

    const publicado = await publicarTorneo({ torneoId: siguiente.id }, escenario.titular.contexto);
    expect(publicado.estado).toBe('registration_open');
  });

  it.fails(
    '[pregunta] D-51 × D-103: la división B de su mismo evento se puede publicar',
    async () => {
      const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 8 });
      const division = await agregarDivision(
        {
          torneoIdOrigen: escenario.torneoId,
          division: 'B',
          nombreCertamen: `Evento ${randomUUID()}`,
          divisionOrigen: 'A',
        },
        escenario.titular.contexto,
      );
      const publicado = await publicarTorneo({ torneoId: division.id }, escenario.titular.contexto);
      expect(publicado.estado).toBe('registration_open');
    },
  );
});

describe('F-07/F-08 · notificaciones accionables de la inscripción (`04` 4.12)', () => {
  it('[5] al organizador le llega `registration_received` cuando un equipo se inscribe', async () => {
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 8 });
    const capitan = await crearUsuarioDePrueba('Capitán que se inscribe');
    const equipo = await crearEquipo(
      {
        nombre: `Equipo ${randomUUID()}`,
        categoriaGenero: 'mixed',
        ciudadId: escenario.ciudadId,
      },
      capitan.contexto,
    );
    await solicitarInscripcion(
      { torneoId: escenario.torneoId, equipoId: equipo.id },
      capitan.contexto,
    );

    const { rows } = await pool().query(
      `SELECT 1 FROM notificacion WHERE usuario_id = $1 AND tipo = 'registration_received'`,
      [escenario.titular.usuarioId],
    );
    expect(rows.length).toBeGreaterThan(0);
  });
});

describe('F-14 · baja de un equipo con el fixture ya armado', () => {
  it('[10] con el torneo suspendido, sus partidos pendientes se resuelven igual (D-08b)', async () => {
    const { darDeBajaDelTorneo } = await import('@/services/inscripciones/darDeBajaDelTorneo');
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 4 });
    const equipos = await inscribirEquipos(escenario, 4);
    await generarYConfirmarFixture(escenario);
    await avanzarEstado(
      { torneoId: escenario.torneoId, estadoDestino: 'suspended' },
      escenario.titular.contexto,
    );

    const seVa = equipos[0]!;
    await darDeBajaDelTorneo(
      { torneoId: escenario.torneoId, equipoId: seVa.equipoId, motivo: 'withdrew' },
      seVa.capitan.contexto,
    );

    const { rows } = await pool().query(
      `SELECT 1 FROM partido WHERE torneo_id = $1 AND estado IN ('unscheduled', 'scheduled', 'postponed')
         AND $2 IN (equipo_local_id, equipo_visitante_id)`,
      [escenario.torneoId, seVa.equipoId],
    );
    expect(rows).toHaveLength(0);
  });
});

describe('F-10 · reprogramar sólo lo que no se resolvió', () => {
  it('[11] un partido dado por ganado por presentación no se puede "reprogramar"', async () => {
    const { registrarNoDisputado } = await import('@/services/competencia/registrarNoDisputado');
    const { programarPartido } = await import('@/services/fixture/programarPartido');
    const { escenario, partido } = await ligaEnCurso();
    await registrarNoDisputado(
      { partidoId: partido.id, resolucion: 'walkover', equipoGanadorId: partido.equipo_local_id },
      escenario.titular.contexto,
    );

    await expect(
      programarPartido(
        {
          partidoId: partido.id,
          fechaHoraProgramada: new Date(Date.now() + 3 * 864e5).toISOString(),
        },
        escenario.titular.contexto,
      ),
    ).rejects.toThrow();
  });
});

describe('F-13 · T10 — cambiar la descripción no notifica', () => {
  it('[9] con el payload real del formulario (manda siempre cupo, dirección y fecha)', async () => {
    const { actualizarTorneo } = await import('@/services/torneos/actualizarTorneo');
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 8 });
    await inscribirEquipos(escenario, 1); // el capitán sigue el torneo automáticamente
    const { rows: actual } = await pool().query<{
      direccion: string;
      cupo_equipos: number;
      fecha_inicio_estimada: Date;
    }>('SELECT direccion, cupo_equipos, fecha_inicio_estimada FROM torneo WHERE id = $1', [
      escenario.torneoId,
    ]);
    const contar = async () =>
      Number(
        (
          await pool().query<{ n: string }>(
            `SELECT count(*) AS n FROM notificacion
             WHERE entidad_origen_id = $1 AND tipo = 'tournament_rules_updated'`,
            [escenario.torneoId],
          )
        ).rows[0]!.n,
      );
    const antes = await contar();

    await actualizarTorneo(
      {
        torneoId: escenario.torneoId,
        descripcion: 'Ahora con buffet y estacionamiento.',
        direccion: actual[0]!.direccion,
        cupoEquipos: actual[0]!.cupo_equipos,
        fechaInicioEstimada: actual[0]!.fecha_inicio_estimada.toISOString(),
      },
      escenario.titular.contexto,
    );

    expect(await contar()).toBe(antes);
  });
});

describe('[5] F-08/F-09 · al aprobar, al capitán se le pide la lista de buena fe', () => {
  it('[5] aprobar la inscripción emite `roster_required` al capitán', async () => {
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 8 });
    const [equipo] = await inscribirEquipos(escenario, 1);

    const { rows } = await pool().query(
      `SELECT 1 FROM notificacion WHERE usuario_id = $1 AND tipo = 'roster_required'`,
      [equipo!.capitan.usuarioId],
    );
    expect(rows.length).toBeGreaterThan(0);
  });

  it('[5] a un colaborador del torneo no le llega la inscripción nueva: no puede resolverla', async () => {
    const { asignarColaborador } = await import('@/services/organizadores/asignarColaborador');
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 8 });
    const colaborador = await crearUsuarioDePrueba('Colaborador');
    await asignarColaborador(
      { torneoId: escenario.torneoId, usuarioId: colaborador.usuarioId },
      escenario.titular.contexto,
    );
    await inscribirEquipos(escenario, 1);

    const { rows } = await pool().query(
      `SELECT 1 FROM notificacion WHERE usuario_id = $1 AND tipo = 'registration_received'`,
      [colaborador.usuarioId],
    );
    expect(rows).toHaveLength(0);
  });
});

describe('[6] F-13/F-14 · los motivos se ven', () => {
  it('[6] la ficha pública de un torneo cancelado dice por qué', async () => {
    const { cancelarTorneo } = await import('@/services/torneos/cancelarTorneo');
    const { obtenerFichaTorneo } = await import('@/services/descubrimiento/obtenerFichaTorneo');
    const { CONTEXTO_PUBLICO } = await import('@/lib/contexto');
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 8 });
    await cancelarTorneo(
      {
        torneoId: escenario.torneoId,
        motivo: 'venue_unavailable',
        motivoDetalle: 'Se inundó la cancha.',
      },
      escenario.titular.contexto,
    );

    const ficha = await obtenerFichaTorneo({ torneoId: escenario.torneoId }, CONTEXTO_PUBLICO);
    expect(ficha.motivoCancelacion).toBe('venue_unavailable');
    expect(ficha.motivoCancelacionDetalle).toBe('Se inundó la cancha.');
  });

  it('[6] el partido que se dio por ganado por una baja explica por qué, sin códigos', async () => {
    const { darDeBajaDelTorneo } = await import('@/services/inscripciones/darDeBajaDelTorneo');
    const { obtenerPartido } = await import('@/services/competencia/obtenerPartido');
    const { CONTEXTO_PUBLICO } = await import('@/lib/contexto');
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 4 });
    const equipos = await inscribirEquipos(escenario, 4);
    await generarYConfirmarFixture(escenario);
    const seVa = equipos[0]!;
    await darDeBajaDelTorneo(
      { torneoId: escenario.torneoId, equipoId: seVa.equipoId, motivo: 'withdrew' },
      seVa.capitan.contexto,
    );

    const { rows } = await pool().query<{ id: string }>(
      `SELECT id FROM partido WHERE torneo_id = $1 AND estado = 'walkover' LIMIT 1`,
      [escenario.torneoId],
    );
    const partido = await obtenerPartido({ partidoId: rows[0]!.id }, CONTEXTO_PUBLICO);
    expect(partido.motivoNoDisputado).toMatch(
      /se dio de baja del torneo\. Motivo: El equipo se retiró\./,
    );
    expect(partido.motivoNoDisputado).not.toMatch(/withdrew/);
  });
});
