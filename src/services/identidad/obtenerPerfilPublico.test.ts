import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contexto } from '@/lib/contexto';

const contextoCon = (usuarioId: string | null): Contexto => ({
  usuarioId,
  permisos: {},
  esSistema: false,
});
const PERFIL = '11111111-1111-1111-1111-111111111111';

function mockearDb(
  perfil: { usuario_id: string | null; visibilidad: 'public' | 'restricted' },
  opciones: {
    vecesJugadorDelPartido?: number;
    equipos?: Array<{ id: string; fecha_incorporacion: Date | null }>;
  } = {},
) {
  vi.doMock('@/db/cliente', () => ({
    obtenerPool: () => ({
      query: async (texto: string) => {
        if (texto.includes('FROM perfil_deportivo p')) {
          return {
            rows: [
              {
                id: PERFIL,
                usuario_id: perfil.usuario_id,
                nombre_visible: 'Juan Pérez',
                foto_url: 'https://ejemplo.com/foto.jpg',
                posicion: 'goalkeeper',
                ciudad_id: 'ciudad-1',
                ciudad_nombre: 'La Plata',
                visibilidad: perfil.visibilidad,
              },
            ],
          };
        }
        if (texto.includes('FROM integrante_equipo ie')) {
          const equipos = opciones.equipos ?? [
            { id: 'equipo-1', fecha_incorporacion: new Date('2024-01-01T00:00:00.000Z') },
          ];
          return {
            rows: equipos.map((e) => ({
              id: e.id,
              nombre: 'Equipo A',
              escudo_url: null,
              categoria_genero: 'male',
              rol_equipo: 'player',
              estado_vinculo: 'active',
              /**
               * `Date`, no texto: la columna es `timestamptz` y `pg` la
               * devuelve así. Acá decía `'2024-01-01T00:00:00.000Z'` y
               * repetía la misma suposición equivocada que el tipo de
               * la consulta, así que el test confirmaba el error en vez
               * de encontrarlo — la ficha de cualquiera con fecha de
               * incorporación tiraba 500 en producción y acá estaba
               * todo verde.
               */
              fecha_incorporacion: e.fecha_incorporacion,
              fecha_baja: null,
            })),
          };
        }
        if (texto.includes('FROM partido') && texto.includes('jugador_del_partido_perfil_id')) {
          return { rows: [{ cantidad: String(opciones.vecesJugadorDelPartido ?? 0) }] };
        }
        return { rows: [] };
      },
    }),
  }));
}

beforeEach(() => vi.resetModules());

describe('obtenerPerfilPublico', () => {
  it('un perfil público muestra todos sus datos', async () => {
    mockearDb({ usuario_id: 'dueño-1', visibilidad: 'public' });
    const { obtenerPerfilPublico } = await import('./obtenerPerfilPublico');
    const perfil = await obtenerPerfilPublico({ perfilId: PERFIL }, contextoCon(null));
    expect(perfil.fotoUrl).toBe('https://ejemplo.com/foto.jpg');
    expect(perfil.posicion).toBe('goalkeeper');
    vi.doUnmock('@/db/cliente');
  });

  it('un perfil restringido oculta foto/posición/ciudad para un visitante, pero nunca los equipos', async () => {
    mockearDb({ usuario_id: 'dueño-1', visibilidad: 'restricted' });
    const { obtenerPerfilPublico } = await import('./obtenerPerfilPublico');
    const perfil = await obtenerPerfilPublico({ perfilId: PERFIL }, contextoCon(null));

    expect(perfil.nombreVisible).toBe('Juan Pérez');
    expect(perfil.equipos).toEqual([
      {
        id: 'equipo-1',
        nombre: 'Equipo A',
        escudoUrl: null,
        categoriaGenero: 'male',
        rolEquipo: 'player',
        esActual: true,
        temporadaInicio: '2024-01-01T00:00:00.000Z',
        temporadaFin: null,
      },
    ]);
    expect(perfil.fotoUrl).toBeNull();
    expect(perfil.posicion).toBeNull();
    expect(perfil.ciudadId).toBeNull();
    expect(perfil.ciudadNombre).toBeNull();
    vi.doUnmock('@/db/cliente');
  });

  it('el propio dueño ve su perfil restringido completo', async () => {
    mockearDb({ usuario_id: 'dueño-1', visibilidad: 'restricted' });
    const { obtenerPerfilPublico } = await import('./obtenerPerfilPublico');
    const perfil = await obtenerPerfilPublico({ perfilId: PERFIL }, contextoCon('dueño-1'));
    expect(perfil.fotoUrl).not.toBeNull();
    expect(perfil.posicion).not.toBeNull();
    vi.doUnmock('@/db/cliente');
  });

  it('cuenta cuántas veces fue elegido jugador del partido', async () => {
    mockearDb({ usuario_id: 'dueño-1', visibilidad: 'public' }, { vecesJugadorDelPartido: 5 });
    const { obtenerPerfilPublico } = await import('./obtenerPerfilPublico');
    const perfil = await obtenerPerfilPublico({ perfilId: PERFIL }, contextoCon(null));
    expect(perfil.vecesJugadorDelPartido).toBe(5);
    vi.doUnmock('@/db/cliente');
  });

  it('sin ninguna elección todavía, es 0 (no null ni undefined)', async () => {
    mockearDb({ usuario_id: 'dueño-1', visibilidad: 'public' });
    const { obtenerPerfilPublico } = await import('./obtenerPerfilPublico');
    const perfil = await obtenerPerfilPublico({ perfilId: PERFIL }, contextoCon(null));
    expect(perfil.vecesJugadorDelPartido).toBe(0);
    vi.doUnmock('@/db/cliente');
  });

  it('perfil inexistente da NO_ENCONTRADO', async () => {
    vi.doMock('@/db/cliente', () => ({
      obtenerPool: () => ({ query: async () => ({ rows: [] }) }),
    }));
    const { obtenerPerfilPublico } = await import('./obtenerPerfilPublico');
    await expect(
      obtenerPerfilPublico({ perfilId: PERFIL }, contextoCon(null)),
    ).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
    vi.doUnmock('@/db/cliente');
  });
});

/**
 * Reportado en vivo: "Ver cómo te ven los demás" tiraba "Algo salió
 * mal". La ficha de quien tenía fecha de incorporación daba 500 y la
 * de quien no la tenía abría bien, que es lo que hacía parecer el
 * problema caprichoso.
 *
 * Las fechas se ordenaban con `localeCompare`, que un `Date` no tiene.
 * Pasó inadvertido porque la consulta las declaraba `string` —una
 * afirmación, no una comprobación— y el fixture repetía la misma
 * suposición.
 */
describe('obtenerPerfilPublico y las fechas de los equipos', () => {
  it('ordena los equipos del más reciente al más viejo', async () => {
    mockearDb(
      { usuario_id: 'usuario-1', visibilidad: 'public' },
      {
        equipos: [
          { id: 'viejo', fecha_incorporacion: new Date('2020-03-01T00:00:00.000Z') },
          { id: 'nuevo', fecha_incorporacion: new Date('2026-12-01T00:00:00.000Z') },
          { id: 'sin-fecha', fecha_incorporacion: null },
        ],
      },
    );
    const { obtenerPerfilPublico } = await import('./obtenerPerfilPublico');
    const perfil = await obtenerPerfilPublico({ perfilId: PERFIL }, contextoCon(null));
    expect(perfil.equipos.map((e) => e.id)).toEqual(['nuevo', 'viejo', 'sin-fecha']);
  });

  /** `PerfilPublico` promete texto: devolver un `Date` engaña a quien lo use. */
  it('devuelve las fechas como texto ISO, no como Date', async () => {
    mockearDb(
      { usuario_id: 'usuario-1', visibilidad: 'public' },
      {
        equipos: [{ id: 'e-1', fecha_incorporacion: new Date('2024-01-01T00:00:00.000Z') }],
      },
    );
    const { obtenerPerfilPublico } = await import('./obtenerPerfilPublico');
    const perfil = await obtenerPerfilPublico({ perfilId: PERFIL }, contextoCon(null));
    expect(perfil.equipos[0]!.temporadaInicio).toBe('2024-01-01T00:00:00.000Z');
  });
});
