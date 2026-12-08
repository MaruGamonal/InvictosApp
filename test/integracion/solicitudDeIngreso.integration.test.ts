import { describe, expect, it } from 'vitest';
import { obtenerPool } from '@/db/cliente';
import { solicitarIngreso } from '@/services/equipos/solicitarIngreso';
import { retirarSolicitudIngreso } from '@/services/equipos/retirarSolicitudIngreso';
import { obtenerMiRolEnEquipo } from '@/services/equipos/obtenerMiRolEnEquipo';
import { crearEquipo } from '@/services/equipos/crearEquipo';
import { crearCiudadDePrueba, crearUsuarioDePrueba } from './_escenarios';

/**
 * UC-53: sumarse a un equipo, y echarse atrás de una solicitud vieja.
 *
 * Desde 242e4a8 sumarse es inmediato: no queda pendiente de que el
 * capitán autorice. Estos tests seguían esperando el pedido pendiente y
 * no se notaba, porque fallaban antes por otra cosa: el aviso al capitán
 * (`team_member_joined`) no pasaba el `CHECK` de `notificacion.tipo`, así
 * que quien se sumaba quedaba adentro y aun así veía un error.
 */
async function escenario() {
  const capitan = await crearUsuarioDePrueba('Capitana');
  const aspirante = await crearUsuarioDePrueba('Aspirante');
  const ciudadId = await crearCiudadDePrueba();
  const equipo = await crearEquipo(
    { nombre: `Equipo ${Date.now()}`, categoriaGenero: 'mixed', ciudadId },
    capitan.contexto,
  );
  return { capitan, aspirante, equipoId: equipo.id };
}

describe('sumarse a un equipo', () => {
  it('suma al plantel al toque, avisa al capitán y sigue al equipo', async () => {
    const { capitan, aspirante, equipoId } = await escenario();

    const antes = await obtenerMiRolEnEquipo({ equipoId }, aspirante.contexto);
    expect(antes).toMatchObject({ roles: [], solicitudPendiente: false });

    await expect(solicitarIngreso({ equipoId }, aspirante.contexto)).resolves.toEqual({
      estado: 'active',
    });

    const despues = await obtenerMiRolEnEquipo({ equipoId }, aspirante.contexto);
    expect(despues).toMatchObject({ roles: ['player'], solicitudPendiente: false });

    const pool = obtenerPool();
    const { rows: avisos } = await pool.query(
      `SELECT 1 FROM notificacion
       WHERE usuario_id = $1 AND tipo = 'team_member_joined' AND entidad_origen_id = $2`,
      [capitan.usuarioId, equipoId],
    );
    expect(avisos.length).toBeGreaterThan(0);

    const { rows: seguimientos } = await pool.query(
      `SELECT 1 FROM seguimiento
       WHERE usuario_id = $1 AND tipo_seguido = 'team' AND entidad_seguida_id = $2`,
      [aspirante.usuarioId, equipoId],
    );
    expect(seguimientos).toHaveLength(1);
  });

  it('una solicitud pendiente de antes se puede retirar, y queda `cancelled`', async () => {
    const { aspirante, equipoId } = await escenario();
    // Ya no se crean: sólo quedan las de cuando hacía falta autorización.
    await obtenerPool().query(
      `INSERT INTO integrante_equipo (equipo_id, perfil_id, rol_equipo, estado_vinculo)
       VALUES ($1, $2, 'player', 'requested')`,
      [equipoId, aspirante.perfilId],
    );
    const pedido = await obtenerMiRolEnEquipo({ equipoId }, aspirante.contexto);
    expect(pedido).toMatchObject({ roles: [], solicitudPendiente: true });

    await retirarSolicitudIngreso({ equipoId }, aspirante.contexto);

    const retirado = await obtenerMiRolEnEquipo({ equipoId }, aspirante.contexto);
    expect(retirado.solicitudPendiente).toBe(false);

    // `cancelled` y no borrado: quien propuso se echó atrás, y eso es
    // parte de la historia del vínculo.
    const { rows } = await obtenerPool().query<{ estado_vinculo: string }>(
      `SELECT estado_vinculo FROM integrante_equipo
       WHERE equipo_id = $1 AND perfil_id = $2`,
      [equipoId, aspirante.perfilId],
    );
    expect(rows[0]?.estado_vinculo).toBe('cancelled');

    // Y retirada, sumarse vuelve a andar.
    await expect(solicitarIngreso({ equipoId }, aspirante.contexto)).resolves.toEqual({
      estado: 'active',
    });
  });

  it('sin solicitud pendiente, retirar no encuentra nada que retirar', async () => {
    const { aspirante, equipoId } = await escenario();
    await expect(retirarSolicitudIngreso({ equipoId }, aspirante.contexto)).rejects.toMatchObject({
      codigo: 'NO_ENCONTRADO',
    });
  });
});
