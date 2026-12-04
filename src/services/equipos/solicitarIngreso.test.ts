import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contexto } from '@/lib/contexto';

const contextoCon = (usuarioId: string | null): Contexto => ({
  usuarioId,
  permisos: {},
  esSistema: false,
});

const notificarMock = vi.fn(async () => {});
const invalidarCacheEquipoMock = vi.fn();

beforeEach(() => {
  vi.resetModules();
  notificarMock.mockClear();
  invalidarCacheEquipoMock.mockClear();
  vi.doMock('@/services/notificaciones/notificar', () => ({ notificar: notificarMock }));
  vi.doMock('@/lib/cache', () => ({ invalidarCacheEquipo: invalidarCacheEquipoMock }));
});

function mockearDb(opciones: {
  estadoEquipo?: string;
  perfilId?: string | null;
  rolesEnEquipo?: string[];
  estadoVinculoExistente?: string;
  gestores?: Array<{ perfil_id: string; usuario_id: string | null }>;
  cuentaConfirmada?: boolean;
}) {
  const consultasDelCliente: { texto: string; valores: unknown[] }[] = [];
  vi.doMock('@/lib/supabase/admin', () => ({
    obtenerClienteAdmin: () => ({ auth: { signInWithOtp: vi.fn(async () => ({ error: null })) } }),
  }));
  vi.doMock('@/db/cliente', () => ({
    obtenerPool: () => ({
      query: async (texto: string) => {
        if (texto.includes('email_confirmado FROM usuario')) {
          return {
            rows: [
              { email: 'usuario@example.com', email_confirmado: opciones.cuentaConfirmada ?? true },
            ],
          };
        }
        if (texto.includes('SELECT estado FROM equipo')) {
          return { rows: opciones.estadoEquipo ? [{ estado: opciones.estadoEquipo }] : [] };
        }
        if (texto.includes('FROM perfil_deportivo WHERE usuario_id')) {
          return { rows: opciones.perfilId ? [{ id: opciones.perfilId }] : [] };
        }
        if (texto.includes('SELECT rol_equipo FROM integrante_equipo')) {
          return { rows: (opciones.rolesEnEquipo ?? []).map((rol_equipo) => ({ rol_equipo })) };
        }
        if (texto.includes('ie.perfil_id, pd.usuario_id')) {
          return { rows: opciones.gestores ?? [] };
        }
        return { rows: [] };
      },
      connect: async () => ({
        query: async (texto: string, valores: unknown[] = []) => {
          consultasDelCliente.push({ texto: texto.trim(), valores });
          if (texto.trim().startsWith('SELECT estado_vinculo')) {
            return {
              rows: opciones.estadoVinculoExistente
                ? [{ estado_vinculo: opciones.estadoVinculoExistente }]
                : [],
            };
          }
          return { rows: [] };
        },
        release: () => {},
      }),
    }),
  }));
  return consultasDelCliente;
}

describe('solicitarIngreso', () => {
  it('suma al plantel en el acto y avisa a capitán y delegados', async () => {
    mockearDb({
      estadoEquipo: 'active',
      perfilId: '21111111-1111-1111-1111-111111111111',
      gestores: [
        { perfil_id: '22222222-2222-2222-2222-222222222222', usuario_id: 'usuario-cap' },
        { perfil_id: '33333333-3333-3333-3333-333333333333', usuario_id: 'usuario-del' },
      ],
    });
    const { solicitarIngreso } = await import('./solicitarIngreso');

    const resultado = await solicitarIngreso(
      { equipoId: '11111111-1111-1111-1111-111111111111' },
      contextoCon('usuario-1'),
    );

    expect(resultado).toEqual({ estado: 'active' });
    expect(notificarMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'team_member_joined',
        destinatarios: { usuarioIds: ['usuario-cap', 'usuario-del'] },
      }),
      expect.anything(),
    );
  });

  it('si ya hay una invitación pendiente, cruza a active y no avisa de nada', async () => {
    mockearDb({
      estadoEquipo: 'active',
      perfilId: '21111111-1111-1111-1111-111111111111',
      estadoVinculoExistente: 'invited',
    });
    const { solicitarIngreso } = await import('./solicitarIngreso');

    const resultado = await solicitarIngreso(
      { equipoId: '11111111-1111-1111-1111-111111111111' },
      contextoCon('usuario-1'),
    );

    expect(resultado).toEqual({ estado: 'active' });
    expect(notificarMock).not.toHaveBeenCalled();
  });

  it('ya es jugador activo del equipo: no hay nada que solicitar', async () => {
    mockearDb({
      estadoEquipo: 'active',
      perfilId: '21111111-1111-1111-1111-111111111111',
      rolesEnEquipo: ['player'],
    });
    const { solicitarIngreso } = await import('./solicitarIngreso');
    await expect(
      solicitarIngreso(
        { equipoId: '11111111-1111-1111-1111-111111111111' },
        contextoCon('usuario-1'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('ya es capitán (o cualquier otro rol activo): tampoco hay nada que solicitar', async () => {
    mockearDb({
      estadoEquipo: 'active',
      perfilId: '21111111-1111-1111-1111-111111111111',
      rolesEnEquipo: ['captain'],
    });
    const { solicitarIngreso } = await import('./solicitarIngreso');
    await expect(
      solicitarIngreso(
        { equipoId: '11111111-1111-1111-1111-111111111111' },
        contextoCon('usuario-1'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('un equipo archivado no admite solicitudes', async () => {
    mockearDb({ estadoEquipo: 'archived', perfilId: '21111111-1111-1111-1111-111111111111' });
    const { solicitarIngreso } = await import('./solicitarIngreso');
    await expect(
      solicitarIngreso(
        { equipoId: '11111111-1111-1111-1111-111111111111' },
        contextoCon('usuario-1'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('equipo inexistente, NO_ENCONTRADO', async () => {
    mockearDb({ perfilId: '21111111-1111-1111-1111-111111111111' });
    const { solicitarIngreso } = await import('./solicitarIngreso');
    await expect(
      solicitarIngreso(
        { equipoId: '11111111-1111-1111-1111-111111111111' },
        contextoCon('usuario-1'),
      ),
    ).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
  });

  it('sin sesión, NO_AUTENTICADO', async () => {
    mockearDb({});
    const { solicitarIngreso } = await import('./solicitarIngreso');
    await expect(
      solicitarIngreso({ equipoId: '11111111-1111-1111-1111-111111111111' }, contextoCon(null)),
    ).rejects.toMatchObject({ codigo: 'NO_AUTENTICADO' });
  });

  it('con la cuenta sin confirmar, CUENTA_NO_CONFIRMADA', async () => {
    mockearDb({
      estadoEquipo: 'active',
      perfilId: '21111111-1111-1111-1111-111111111111',
      cuentaConfirmada: false,
    });
    const { solicitarIngreso } = await import('./solicitarIngreso');
    await expect(
      solicitarIngreso(
        { equipoId: '11111111-1111-1111-1111-111111111111' },
        contextoCon('usuario-1'),
      ),
    ).rejects.toMatchObject({ codigo: 'CUENTA_NO_CONFIRMADA' });
  });
});

/**
 * El remedio que reemplaza a la autorización del capitán es que pueda
 * sacar a quien no corresponda. Sin esto, sacar y volver a entrar sería
 * un bucle que el capitán no puede ganar, y ese remedio no existiría.
 */
describe('solicitarIngreso después de que el capitán te dio de baja', () => {
  it('no deja volver a entrar, y dice qué hacer', async () => {
    mockearDb({
      estadoEquipo: 'active',
      perfilId: '21111111-1111-1111-1111-111111111111',
      estadoVinculoExistente: 'removed',
    });
    const { solicitarIngreso } = await import('./solicitarIngreso');

    const fallo = await solicitarIngreso(
      { equipoId: '11111111-1111-1111-1111-111111111111' },
      contextoCon('usuario-1'),
    ).catch((e) => e);

    expect(fallo.codigo).toBe('DATOS_INVALIDOS');
    expect(fallo.detalle[0].problema).toMatch(/te dio de baja/i);
    expect(notificarMock).not.toHaveBeenCalled();
  });

  /** Irse por cuenta propia no cierra nada: no hubo decisión que respetar. */
  it('pero sí deja volver a quien se había ido solo', async () => {
    mockearDb({
      estadoEquipo: 'active',
      perfilId: '21111111-1111-1111-1111-111111111111',
      estadoVinculoExistente: 'left',
    });
    const { solicitarIngreso } = await import('./solicitarIngreso');

    const resultado = await solicitarIngreso(
      { equipoId: '11111111-1111-1111-1111-111111111111' },
      contextoCon('usuario-1'),
    );

    expect(resultado).toEqual({ estado: 'active' });
  });
});

/**
 * Entrar al plantel trae dos cosas más, que vivían en
 * `resolverSolicitudIngreso` porque era ahí donde alguien pasaba a
 * `active`. Al volverse inmediato sumarse, el momento se mudó y ellas
 * tenían que venir.
 */
describe('solicitarIngreso y lo que arrastra entrar al plantel', () => {
  /**
   * Reportado en vivo: quien se sumaba no aparecía en el plantel. El
   * síntoma no se parece a la causa —la ficha ofrecía "Dejar equipo",
   * porque eso se calcula con la sesión real, pero la lista de
   * integrantes era la versión cacheada—, así que parecía que sumarse
   * no había funcionado cuando sí.
   */
  it('tira la ficha cacheada del equipo', async () => {
    mockearDb({ estadoEquipo: 'active', perfilId: '21111111-1111-1111-1111-111111111111' });
    const { solicitarIngreso } = await import('./solicitarIngreso');
    await solicitarIngreso(
      { equipoId: '11111111-1111-1111-1111-111111111111' },
      contextoCon('usuario-1'),
    );
    expect(invalidarCacheEquipoMock).toHaveBeenCalledWith('11111111-1111-1111-1111-111111111111');
  });

  /** Entrar al plantel es seguir al equipo (D-85, D-86). */
  it('sigue al equipo automáticamente', async () => {
    const consultas = mockearDb({
      estadoEquipo: 'active',
      perfilId: '21111111-1111-1111-1111-111111111111',
    });
    const { solicitarIngreso } = await import('./solicitarIngreso');
    await solicitarIngreso(
      { equipoId: '11111111-1111-1111-1111-111111111111' },
      contextoCon('usuario-1'),
    );
    const seguimiento = consultas.find((c) => c.texto.includes('INSERT INTO seguimiento'));
    expect(seguimiento?.valores).toEqual(['usuario-1', '11111111-1111-1111-1111-111111111111']);
  });

  /** A quien no entró no hay ficha que tirar ni equipo que seguir. */
  it('no hace ninguna de las dos si el capitán lo había dado de baja', async () => {
    const consultas = mockearDb({
      estadoEquipo: 'active',
      perfilId: '21111111-1111-1111-1111-111111111111',
      estadoVinculoExistente: 'removed',
    });
    const { solicitarIngreso } = await import('./solicitarIngreso');
    await solicitarIngreso(
      { equipoId: '11111111-1111-1111-1111-111111111111' },
      contextoCon('usuario-1'),
    ).catch(() => {});
    expect(invalidarCacheEquipoMock).not.toHaveBeenCalled();
    expect(consultas.find((c) => c.texto.includes('INSERT INTO seguimiento'))).toBeUndefined();
  });
});
