import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { obtenerPool } from '@/db/cliente';
import { cargarResultado } from '@/services/competencia/cargarResultado';
import { disputarResultado } from '@/services/competencia/disputarResultado';
import { crearEquipo } from '@/services/equipos/crearEquipo';
import { solicitarInscripcion } from '@/services/inscripciones/solicitarInscripcion';
import { generarFixture } from '@/services/fixture/generarFixture';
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
 * Gaps funcionales conocidos — validación del 30/11/2026
 * (`docs/contexto/validacion-funcional-2026-11-30.md`).
 *
 * Cada prueba afirma lo que **dice la documentación** (`06`, `11`, `05`)
 * y hoy **falla**, porque el producto todavía no lo cumple. Están
 * marcadas con `it.fails` para que la suite quede en verde mientras el
 * gap sigue abierto; el número entre corchetes es el del informe.
 *
 * **Cuando se arregle un gap, su prueba se pone en rojo** —`it.fails`
 * pasa a fallar porque la afirmación ya se cumple—. Es la señal: cambiar
 * ese `it.fails` por `it` y, si corresponde, moverla al archivo de
 * integración de su dominio. No borrarla.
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
  it.fails('[3] el equipo rival conserva la objeción durante 72 horas', async () => {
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

describe('F-11/F-12 · un capitán no pasa por encima de la respuesta del rival', () => {
  it.fails('[1] no puede recargar un resultado que el organizador ya confirmó', async () => {
    const { escenario, partido, capitanLocal } = await ligaEnCurso();
    const cargado = await cargarResultado(
      { partidoId: partido.id, version: partido.version, golesLocal: 0, golesVisitante: 3 },
      escenario.titular.contexto,
    );

    await expect(
      cargarResultado(
        { partidoId: partido.id, version: cargado.version, golesLocal: 5, golesVisitante: 0 },
        capitanLocal.contexto,
      ),
    ).rejects.toThrow();
  });

  it.fails(
    '[1] el rival no puede pisar el resultado cargado por el otro capitán: confirma u objeta',
    async () => {
      const { partido, capitanLocal, capitanVisitante } = await ligaEnCurso();
      const cargado = await cargarResultado(
        { partidoId: partido.id, version: partido.version, golesLocal: 2, golesVisitante: 1 },
        capitanLocal.contexto,
      );
      expect(cargado.estadoResultado).toBe('loaded');

      await expect(
        cargarResultado(
          { partidoId: partido.id, version: cargado.version, golesLocal: 1, golesVisitante: 2 },
          capitanVisitante.contexto,
        ),
      ).rejects.toThrow();
    },
  );
});

describe('F-10 · eliminación directa — un empate se tiene que poder definir', () => {
  it.fails('[2] con las semifinales empatadas, la final se puede generar', async () => {
    const escenario = await crearTorneoDePrueba({ formato: 'knockout', cupoEquipos: 4 });
    await inscribirEquipos(escenario, 4);
    await generarYConfirmarFixture(escenario);

    const { rows: semis } = await pool().query<{ id: string; version: number; fase_id: string }>(
      'SELECT id, version, fase_id FROM partido WHERE torneo_id = $1',
      [escenario.torneoId],
    );
    for (const semi of semis) {
      await cargarResultado(
        { partidoId: semi.id, version: semi.version, golesLocal: 1, golesVisitante: 1 },
        escenario.titular.contexto,
      );
    }

    // No hay campo de penales ni de ganador en `cargarResultado`: la única
    // salida sería mentir el marcador.
    const propuesta = await generarFixture(
      { faseId: semis[0]!.fase_id },
      escenario.titular.contexto,
    );
    expect(propuesta.partidos).toHaveLength(1);
  });
});

describe('F-04 · D-51 — "un torneo publicado a la vez" para organizaciones sin verificar', () => {
  it.fails('[4] después de finalizar su torneo, puede publicar el siguiente', async () => {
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
  it.fails(
    '[5] al organizador le llega `registration_received` cuando un equipo se inscribe',
    async () => {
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
    },
  );
});

describe('F-14 · baja de un equipo con el fixture ya armado', () => {
  it.fails(
    '[10] con el torneo suspendido, sus partidos pendientes se resuelven igual (D-08b)',
    async () => {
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
    },
  );
});

describe('F-10 · reprogramar sólo lo que no se resolvió', () => {
  it.fails(
    '[11] un partido dado por ganado por presentación no se puede "reprogramar"',
    async () => {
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
    },
  );
});

describe('F-13 · T10 — cambiar la descripción no notifica', () => {
  it.fails(
    '[9] con el payload real del formulario (manda siempre cupo, dirección y fecha)',
    async () => {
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
    },
  );
});
