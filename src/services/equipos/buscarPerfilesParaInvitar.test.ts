import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contexto } from '@/lib/contexto';

const CAPITAN: Contexto = { usuarioId: 'usuario-1', permisos: {}, esSistema: false };
const EQUIPO = '11111111-1111-1111-1111-111111111111';

beforeEach(() => vi.resetModules());

type Fila = {
  id: string;
  nombre_visible: string;
  visibilidad: 'public' | 'restricted';
  ciudad_nombre: string | null;
  equipos: string | null;
};

function mockearDb(opciones: {
  perfilId?: string | null;
  rolesEnEquipo?: string[];
  perfiles?: Fila[];
  dentroDelLimite?: boolean;
}) {
  const consultas: { texto: string; valores: unknown[] }[] = [];
  vi.doMock('@/db/cliente', () => ({
    obtenerPool: () => ({
      query: async (texto: string, valores: unknown[] = []) => {
        consultas.push({ texto: texto.trim(), valores });
        if (texto.includes('FROM perfil_deportivo WHERE usuario_id')) {
          return {
            rows: opciones.perfilId === null ? [] : [{ id: opciones.perfilId ?? 'perfil-1' }],
          };
        }
        if (texto.includes('FROM integrante_equipo') && texto.includes('rol_equipo')) {
          return {
            rows: (opciones.rolesEnEquipo ?? ['captain']).map((rol_equipo) => ({ rol_equipo })),
          };
        }
        if (texto.includes('FROM perfil_deportivo p')) return { rows: opciones.perfiles ?? [] };
        return { rows: [] };
      },
    }),
  }));
  vi.doMock('@/lib/limiteFrecuencia', () => ({
    verificarLimite: async () => opciones.dentroDelLimite ?? true,
  }));
  return consultas;
}

const fila = (over: Partial<Fila> = {}): Fila => ({
  id: 'p-9',
  nombre_visible: 'Lucía Martínez',
  visibilidad: 'public',
  ciudad_nombre: 'La Plata',
  equipos: 'Las Pumas',
  ...over,
});

describe('buscarPerfilesParaInvitar', () => {
  it('quien no puede gestionar el plantel no busca', async () => {
    mockearDb({ rolesEnEquipo: ['player'] });
    const { buscarPerfilesParaInvitar } = await import('./buscarPerfilesParaInvitar');
    await expect(
      buscarPerfilesParaInvitar({ equipoId: EQUIPO, texto: 'martinez' }, CAPITAN),
    ).rejects.toMatchObject({ codigo: 'SIN_PERMISO' });
  });

  it('un perfil público muestra sus equipos y su ciudad', async () => {
    mockearDb({ perfiles: [fila()] });
    const { buscarPerfilesParaInvitar } = await import('./buscarPerfilesParaInvitar');
    const { perfiles } = await buscarPerfilesParaInvitar(
      { equipoId: EQUIPO, texto: 'martinez' },
      CAPITAN,
    );
    expect(perfiles).toEqual([
      { perfilId: 'p-9', nombreVisible: 'Lucía Martínez', detalle: 'Las Pumas · La Plata' },
    ]);
  });

  /**
   * Un perfil `restricted` oculta el perfil, nunca la participación
   * (`02`, UC-04): los equipos siguen estando, la ciudad no.
   */
  it('un perfil restringido muestra los equipos pero no la ciudad', async () => {
    mockearDb({ perfiles: [fila({ visibilidad: 'restricted' })] });
    const { buscarPerfilesParaInvitar } = await import('./buscarPerfilesParaInvitar');
    const { perfiles } = await buscarPerfilesParaInvitar(
      { equipoId: EQUIPO, texto: 'martinez' },
      CAPITAN,
    );
    expect(perfiles[0]!.detalle).toBe('Las Pumas');
    expect(JSON.stringify(perfiles)).not.toContain('La Plata');
  });

  it('sin equipos ni ciudad visible, no inventa un detalle', async () => {
    mockearDb({ perfiles: [fila({ visibilidad: 'restricted', equipos: null })] });
    const { buscarPerfilesParaInvitar } = await import('./buscarPerfilesParaInvitar');
    const { perfiles } = await buscarPerfilesParaInvitar(
      { equipoId: EQUIPO, texto: 'martinez' },
      CAPITAN,
    );
    expect(perfiles[0]!.detalle).toBeNull();
  });

  it('exige al menos tres letras', async () => {
    mockearDb({});
    const { buscarPerfilesParaInvitar } = await import('./buscarPerfilesParaInvitar');
    await expect(
      buscarPerfilesParaInvitar({ equipoId: EQUIPO, texto: 'ma' }, CAPITAN),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('pasado el límite de búsquedas, corta', async () => {
    mockearDb({ dentroDelLimite: false });
    const { buscarPerfilesParaInvitar } = await import('./buscarPerfilesParaInvitar');
    await expect(
      buscarPerfilesParaInvitar({ equipoId: EQUIPO, texto: 'martinez' }, CAPITAN),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  /** Invitar de nuevo a quien ya está no hace nada: no se ofrece. */
  it('excluye a quien ya está en el plantel o tiene invitación sin responder', async () => {
    const consultas = mockearDb({ perfiles: [] });
    const { buscarPerfilesParaInvitar } = await import('./buscarPerfilesParaInvitar');
    await buscarPerfilesParaInvitar({ equipoId: EQUIPO, texto: 'martinez' }, CAPITAN);

    const busqueda = consultas.find((c) => c.texto.includes('FROM perfil_deportivo p'))!;
    expect(busqueda.texto).toContain('NOT EXISTS');
    expect(busqueda.texto).toContain("IN ('active', 'invited')");
    expect(busqueda.texto).toContain('LIMIT 10');
    expect(busqueda.valores).toEqual([EQUIPO, '%martinez%']);
  });
});
