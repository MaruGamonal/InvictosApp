import { describe, expect, it } from 'vitest';
import { obtenerPool } from '@/db/cliente';
import { cargarResultado } from '@/services/competencia/cargarResultado';
import { obtenerPartido } from '@/services/competencia/obtenerPartido';
import { generarFixture } from '@/services/fixture/generarFixture';
import { crearTorneoDePrueba, generarYConfirmarFixture, inscribirEquipos } from './_escenarios';

/**
 * Eliminación directa: un empate se define por penales.
 *
 * Antes no había dónde anotarlos. `cargarResultado` aceptaba un 1 a 1
 * en una semifinal y `generarFixture` después no podía armar la final:
 * el torneo quedaba trabado y la única salida era mentir el marcador.
 *
 * Los penales van aparte del marcador (el partido terminó 1 a 1) y se
 * piden sólo cuando hacen falta: en una llave que terminó empatada.
 */

interface PartidoDeLlave {
  id: string;
  version: number;
  fase_id: string;
  equipo_local_id: string;
  equipo_visitante_id: string;
}

async function semifinales() {
  const escenario = await crearTorneoDePrueba({ formato: 'knockout', cupoEquipos: 4 });
  await inscribirEquipos(escenario, 4);
  await generarYConfirmarFixture(escenario);
  const { rows } = await obtenerPool().query<PartidoDeLlave>(
    `SELECT id, version, fase_id, equipo_local_id, equipo_visitante_id
     FROM partido WHERE torneo_id = $1 ORDER BY id`,
    [escenario.torneoId],
  );
  return { escenario, semis: rows };
}

describe('llave empatada', () => {
  it('sin penales, se rechaza diciendo qué falta', async () => {
    const { escenario, semis } = await semifinales();
    const semi = semis[0]!;

    await expect(
      cargarResultado(
        { partidoId: semi.id, version: semi.version, golesLocal: 1, golesVisitante: 1 },
        escenario.titular.contexto,
      ),
    ).rejects.toMatchObject({ codigo: 'LLAVE_EMPATADA_SIN_DEFINICION' });
  });

  it('con penales empatados, también: no definen nada', async () => {
    const { escenario, semis } = await semifinales();
    const semi = semis[0]!;

    await expect(
      cargarResultado(
        {
          partidoId: semi.id,
          version: semi.version,
          golesLocal: 1,
          golesVisitante: 1,
          penalesLocal: 3,
          penalesVisitante: 3,
        },
        escenario.titular.contexto,
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('con penales, la final se arma con quien ganó cada tanda', async () => {
    const { escenario, semis } = await semifinales();
    const [primera, segunda] = semis as [PartidoDeLlave, PartidoDeLlave];

    // Primera: 1 a 1, gana el local por penales. Segunda: 0 a 0, gana el visitante.
    await cargarResultado(
      {
        partidoId: primera.id,
        version: primera.version,
        golesLocal: 1,
        golesVisitante: 1,
        penalesLocal: 4,
        penalesVisitante: 3,
      },
      escenario.titular.contexto,
    );
    await cargarResultado(
      {
        partidoId: segunda.id,
        version: segunda.version,
        golesLocal: 0,
        golesVisitante: 0,
        penalesLocal: 2,
        penalesVisitante: 4,
      },
      escenario.titular.contexto,
    );

    const final = await generarFixture({ faseId: primera.fase_id }, escenario.titular.contexto);
    expect(final.partidos).toHaveLength(1);
    const finalistas = [final.partidos[0]!.equipoLocalId, final.partidos[0]!.equipoVisitanteId];
    expect(finalistas.sort()).toEqual(
      [primera.equipo_local_id, segunda.equipo_visitante_id].sort(),
    );

    // Y el detalle del partido lo cuenta: el marcador queda como fue.
    const visto = await obtenerPartido({ partidoId: primera.id }, escenario.titular.contexto);
    expect(visto.esEliminacion).toBe(true);
    expect([visto.golesLocal, visto.golesVisitante]).toEqual([1, 1]);
    expect([visto.penalesLocal, visto.penalesVisitante]).toEqual([4, 3]);
  });

  it('corregir a un resultado que no es empate borra los penales', async () => {
    const { escenario, semis } = await semifinales();
    const semi = semis[0]!;
    const cargado = await cargarResultado(
      {
        partidoId: semi.id,
        version: semi.version,
        golesLocal: 1,
        golesVisitante: 1,
        penalesLocal: 5,
        penalesVisitante: 4,
      },
      escenario.titular.contexto,
    );

    const corregido = await cargarResultado(
      { partidoId: semi.id, version: cargado.version, golesLocal: 2, golesVisitante: 1 },
      escenario.titular.contexto,
    );
    expect([corregido.penalesLocal, corregido.penalesVisitante]).toEqual([null, null]);
  });
});

describe('fuera de una llave empatada, los penales sobran', () => {
  it('en una llave que no terminó empatada se rechazan', async () => {
    const { escenario, semis } = await semifinales();
    const semi = semis[0]!;

    await expect(
      cargarResultado(
        {
          partidoId: semi.id,
          version: semi.version,
          golesLocal: 2,
          golesVisitante: 1,
          penalesLocal: 4,
          penalesVisitante: 3,
        },
        escenario.titular.contexto,
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('en una liga un empate es un empate, sin penales', async () => {
    const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 4 });
    await inscribirEquipos(escenario, 4);
    await generarYConfirmarFixture(escenario);
    const { rows } = await obtenerPool().query<{ id: string; version: number }>(
      'SELECT id, version FROM partido WHERE torneo_id = $1 LIMIT 1',
      [escenario.torneoId],
    );
    const partido = rows[0]!;

    const empate = await cargarResultado(
      { partidoId: partido.id, version: partido.version, golesLocal: 1, golesVisitante: 1 },
      escenario.titular.contexto,
    );
    expect(empate.estado).toBe('played');

    await expect(
      cargarResultado(
        {
          partidoId: partido.id,
          version: empate.version,
          golesLocal: 1,
          golesVisitante: 1,
          penalesLocal: 4,
          penalesVisitante: 3,
        },
        escenario.titular.contexto,
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });
});
