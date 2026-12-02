import { describe, expect, it } from 'vitest';
import { obtenerPool } from '@/db/cliente';
import { CONTEXTO_PUBLICO } from '@/lib/contexto';
import { cargarResultado } from '@/services/competencia/cargarResultado';
import { obtenerPartido } from '@/services/competencia/obtenerPartido';
import { crearTorneoDePrueba, generarYConfirmarFixture, inscribirEquipos } from './_escenarios';

/**
 * `05` §5: "Se corrige un resultado ya cargado → la corrección es
 * visible y trazable (quién y cuándo)". Antes la carga nueva pisaba la
 * anterior y no quedaba nada: ni el marcador de antes ni que hubo un
 * cambio.
 */

async function partidoEnCurso() {
  const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 4 });
  await inscribirEquipos(escenario, 4);
  await generarYConfirmarFixture(escenario);
  const { rows } = await obtenerPool().query<{ id: string; version: number }>(
    'SELECT id, version FROM partido WHERE torneo_id = $1 LIMIT 1',
    [escenario.torneoId],
  );
  return { escenario, partido: rows[0]! };
}

describe('corregir un resultado deja rastro', () => {
  it('la primera carga no es una corrección', async () => {
    const { escenario, partido } = await partidoEnCurso();
    await cargarResultado(
      { partidoId: partido.id, version: partido.version, golesLocal: 2, golesVisitante: 1 },
      escenario.titular.contexto,
    );

    const visto = await obtenerPartido({ partidoId: partido.id }, CONTEXTO_PUBLICO);
    expect(visto.correcciones).toEqual([]);
  });

  it('cambiar el marcador guarda el anterior, quién y cuándo — y se ve sin sesión', async () => {
    const { escenario, partido } = await partidoEnCurso();
    const primera = await cargarResultado(
      { partidoId: partido.id, version: partido.version, golesLocal: 2, golesVisitante: 1 },
      escenario.titular.contexto,
    );
    await cargarResultado(
      { partidoId: partido.id, version: primera.version, golesLocal: 2, golesVisitante: 2 },
      escenario.titular.contexto,
    );

    const visto = await obtenerPartido({ partidoId: partido.id }, CONTEXTO_PUBLICO);
    expect([visto.golesLocal, visto.golesVisitante]).toEqual([2, 2]);
    expect(visto.correcciones).toHaveLength(1);
    expect(visto.correcciones[0]).toMatchObject({
      golesLocalAnterior: 2,
      golesVisitanteAnterior: 1,
      corregidoPor: 'Organizador de prueba',
    });
  });

  it('volver a guardar el mismo marcador (por ejemplo, para sumar goleadores) no es una corrección', async () => {
    const { escenario, partido } = await partidoEnCurso();
    const primera = await cargarResultado(
      { partidoId: partido.id, version: partido.version, golesLocal: 1, golesVisitante: 0 },
      escenario.titular.contexto,
    );
    await cargarResultado(
      { partidoId: partido.id, version: primera.version, golesLocal: 1, golesVisitante: 0 },
      escenario.titular.contexto,
    );

    const visto = await obtenerPartido({ partidoId: partido.id }, CONTEXTO_PUBLICO);
    expect(visto.correcciones).toEqual([]);
  });
});
