import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { obtenerPool } from '@/db/cliente';
import { crearEquipo } from '@/services/equipos/crearEquipo';
import { cambiarRolIntegrante } from '@/services/equipos/cambiarRolIntegrante';
import { crearCiudadDePrueba, crearUsuarioDePrueba } from './_escenarios';

/**
 * El capitán que juega (revisión de diseño, cuarta corrida).
 *
 * Crear un equipo le daba a quien lo creaba sólo el rol `captain`, y no
 * había forma de sumarse `player`. En la lista de buena fe entraba como
 * "sin cupo (DT o delegado)": sin goles, tarjetas ni jugador del
 * partido. En el fútbol amateur el capitán casi siempre juega.
 */
async function rolesActivos(equipoId: string, perfilId: string): Promise<string[]> {
  const { rows } = await obtenerPool().query<{ rol_equipo: string }>(
    `SELECT rol_equipo FROM integrante_equipo
     WHERE equipo_id = $1 AND perfil_id = $2 AND estado_vinculo = 'active'
     ORDER BY rol_equipo`,
    [equipoId, perfilId],
  );
  return rows.map((r) => r.rol_equipo);
}

describe('el capitán que juega', () => {
  it('al crear un equipo, quien lo crea queda como capitán y jugador', async () => {
    const capitan = await crearUsuarioDePrueba('Capitana que juega');
    const ciudadId = await crearCiudadDePrueba();
    const { id } = await crearEquipo(
      { nombre: `Equipo ${randomUUID()}`, categoriaGenero: 'mixed', ciudadId },
      capitan.contexto,
    );
    expect(await rolesActivos(id, capitan.perfilId)).toEqual(['captain', 'player']);
  });

  it('quien sólo lo gestiona puede crearlo sin anotarse como jugador', async () => {
    const capitan = await crearUsuarioDePrueba('Capitán que no juega');
    const { id } = await crearEquipo(
      { nombre: `Equipo ${randomUUID()}`, categoriaGenero: 'mixed', vaAJugar: false },
      capitan.contexto,
    );
    expect(await rolesActivos(id, capitan.perfilId)).toEqual(['captain']);
  });

  it('el capitán se suma y se saca como jugador desde la gestión del equipo', async () => {
    const capitan = await crearUsuarioDePrueba('Capitán que cambia de idea');
    const { id } = await crearEquipo(
      { nombre: `Equipo ${randomUUID()}`, categoriaGenero: 'mixed', vaAJugar: false },
      capitan.contexto,
    );
    const cambio = { equipoId: id, perfilId: capitan.perfilId, rol: 'player' as const };

    await cambiarRolIntegrante({ ...cambio, accion: 'asignar' }, capitan.contexto);
    expect(await rolesActivos(id, capitan.perfilId)).toEqual(['captain', 'player']);

    await cambiarRolIntegrante({ ...cambio, accion: 'quitar' }, capitan.contexto);
    expect(await rolesActivos(id, capitan.perfilId)).toEqual(['captain']);
  });

  /** Sacarle a alguien su único rol es sacarlo del equipo: eso tiene su propia acción. */
  it('no se le quita "jugador" a quien no tiene otro rol en el equipo', async () => {
    const capitan = await crearUsuarioDePrueba('Capitana');
    const jugador = await crearUsuarioDePrueba('Jugador');
    const { id } = await crearEquipo(
      { nombre: `Equipo ${randomUUID()}`, categoriaGenero: 'mixed' },
      capitan.contexto,
    );
    await obtenerPool().query(
      `INSERT INTO integrante_equipo (equipo_id, perfil_id, rol_equipo, estado_vinculo, fecha_incorporacion)
       VALUES ($1, $2, 'player', 'active', now())`,
      [id, jugador.perfilId],
    );

    await expect(
      cambiarRolIntegrante(
        { equipoId: id, perfilId: jugador.perfilId, rol: 'player', accion: 'quitar' },
        capitan.contexto,
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    expect(await rolesActivos(id, jugador.perfilId)).toEqual(['player']);
  });
});
