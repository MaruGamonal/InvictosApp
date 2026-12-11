import { describe, expect, it } from 'vitest';
import { CONTEXTO_PUBLICO } from '@/lib/contexto';
import { crearEquipo } from '@/services/equipos/crearEquipo';
import { archivarEquipo } from '@/services/equipos/archivarEquipo';
import { obtenerPerfilPublico } from '@/services/identidad/obtenerPerfilPublico';
import { crearUsuarioDePrueba } from './_escenarios';

/**
 * T27 — Los equipos que muestra la ficha del jugador, contra Postgres
 * real.
 *
 * Va acá y no en una prueba con la base simulada porque la regla **es**
 * la consulta: con el pool simulado, las filas las decide el propio
 * test, así que afirmar sobre ellas probaría el mock. Lo único que
 * quedaría es comparar el texto del SQL, que pasa igual si la condición
 * está escrita y no filtra nada.
 *
 * Reportado en vivo: "los equipos archivados no deben aparecer en el
 * perfil del jugador". Ya no aparecían en la búsqueda de equipos ni al
 * invitar integrantes; la ficha era el lugar que había quedado sin
 * tocar, y ahí el equipo archivado seguía con su escudo y su enlace.
 */
describe('los equipos que muestra la ficha del jugador', () => {
  it('no lista un equipo archivado, y sí los que siguen activos', async () => {
    const capitana = await crearUsuarioDePrueba('Capitana de prueba');

    const vigente = await crearEquipo(
      { nombre: `Vigente ${Date.now()}`, categoriaGenero: 'female' },
      capitana.contexto,
    );
    const archivado = await crearEquipo(
      { nombre: `Archivado ${Date.now()}`, categoriaGenero: 'female' },
      capitana.contexto,
    );

    // Antes de archivar están los dos: si esto fallara, el caso de
    // abajo pasaría por la razón equivocada —por no encontrar nada—.
    const antes = await obtenerPerfilPublico({ perfilId: capitana.perfilId }, CONTEXTO_PUBLICO);
    expect(antes.equipos.map((e) => e.id).sort()).toEqual([archivado.id, vigente.id].sort());

    await archivarEquipo({ equipoId: archivado.id }, capitana.contexto);

    const despues = await obtenerPerfilPublico({ perfilId: capitana.perfilId }, CONTEXTO_PUBLICO);
    expect(despues.equipos.map((e) => e.id)).toEqual([vigente.id]);
  });

  /**
   * El vínculo de la persona con el equipo archivado sigue `active` —
   * archivar el equipo no da de baja a nadie—. Lo que decide es el
   * estado del equipo, no el del vínculo.
   */
  it('lo saca aunque la persona siga como integrante activa', async () => {
    const capitana = await crearUsuarioDePrueba('Capitana de prueba');
    const equipo = await crearEquipo(
      { nombre: `Solo archivado ${Date.now()}`, categoriaGenero: 'mixed' },
      capitana.contexto,
    );
    await archivarEquipo({ equipoId: equipo.id }, capitana.contexto);

    const perfil = await obtenerPerfilPublico({ perfilId: capitana.perfilId }, CONTEXTO_PUBLICO);
    expect(perfil.equipos).toEqual([]);
  });
});
