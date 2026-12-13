import { afterEach, describe, expect, it, vi } from 'vitest';

const equipo = {
  nombre: 'Deportivo Norte',
  escudoUrl: 'https://imagenes.invalid/escudo.png' as string | null,
  ciudad: { id: 'c', nombre: 'Banfield' },
  categoriaGenero: 'mixed',
  estado: 'active',
  plantel: [{}, {}, {}],
};

vi.mock('@/services/equipos/obtenerEquipoPublico', () => ({
  obtenerEquipoPublico: vi.fn(async () => equipo),
}));

import { dibujarImagenDelEquipo, TAMANO } from './_imagenParaCompartir';

afterEach(() => vi.unstubAllGlobals());

/**
 * La imagen al compartir el link de un equipo: lo que se cuida es que
 * siempre salga, también sin escudo —la mayoría de los equipos nuevos—,
 * que es cuando antes el link quedaba sin vista previa.
 */
describe('la imagen para compartir un equipo', () => {
  it('es un PNG de 1200×630', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    );
    const respuesta = await dibujarImagenDelEquipo('id-del-equipo');
    expect(TAMANO).toEqual({ width: 1200, height: 630 });
    expect(respuesta.headers.get('content-type')).toBe('image/png');
    const png = Buffer.from(await respuesta.arrayBuffer());
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });

  it('sin escudo sale igual, con la inicial', async () => {
    equipo.escudoUrl = null;
    const fetchFalso = vi.fn();
    vi.stubGlobal('fetch', fetchFalso);
    const respuesta = await dibujarImagenDelEquipo('id-del-equipo');
    expect(fetchFalso).not.toHaveBeenCalled();
    expect(respuesta.status).toBe(200);
    expect((await respuesta.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });
});
