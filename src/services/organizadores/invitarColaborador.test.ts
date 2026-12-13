import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contexto } from '@/lib/contexto';

const contextoCon = (usuarioId: string | null): Contexto => ({
  usuarioId,
  permisos: {},
  esSistema: false,
});
const TORNEO = '11111111-1111-1111-1111-111111111111';
const ORG = '22222222-2222-2222-2222-222222222222';

beforeEach(() => vi.resetModules());

function mockearDb(opciones: {
  rolEnOrganizacion?: 'owner' | 'admin';
  usuarioExistente?: { id: string; estado: string } | null;
  usuarioPorId?: { id: string; email: string; estado: string } | null;
}) {
  const inserts: string[] = [];
  vi.doMock('@/db/cliente', () => ({
    obtenerPool: () => ({
      query: async (texto: string) => {
        if (texto.includes('FROM torneo WHERE id')) {
          return { rows: [{ organizacion_id: ORG }] };
        }
        if (texto.includes('FROM miembro_organizacion')) {
          return { rows: opciones.rolEnOrganizacion ? [{ rol: opciones.rolEnOrganizacion }] : [] };
        }
        if (texto.includes('FROM colaborador_torneo')) {
          return { rows: [] };
        }
        if (texto.includes('FROM usuario WHERE email')) {
          return { rows: opciones.usuarioExistente ? [opciones.usuarioExistente] : [] };
        }
        if (texto.includes('FROM usuario WHERE id')) {
          return { rows: opciones.usuarioPorId ? [opciones.usuarioPorId] : [] };
        }
        if (
          texto.trim().startsWith('INSERT INTO usuario') ||
          texto.trim().startsWith('INSERT INTO colaborador_torneo')
        ) {
          inserts.push(texto.trim());
          return { rows: [] };
        }
        return { rows: [] };
      },
    }),
  }));
  return inserts;
}

describe('invitarColaborador', () => {
  it('el titular invita a alguien sin cuenta: se crea invited, se manda el enlace y queda asignado', async () => {
    const inserts = mockearDb({ rolEnOrganizacion: 'owner', usuarioExistente: null });
    const inviteUserByEmail = vi.fn().mockResolvedValue({
      data: { user: { id: '44444444-4444-4444-4444-444444444444' } },
      error: null,
    });
    vi.doMock('@/lib/supabase/admin', () => ({
      obtenerClienteAdmin: () => ({ auth: { admin: { inviteUserByEmail } } }),
    }));

    const { invitarColaborador } = await import('./invitarColaborador');
    const resultado = await invitarColaborador(
      { torneoId: TORNEO, email: 'nuevo@example.com', nombreCompleto: 'Nuevo Colaborador' },
      contextoCon('usuario-titular'),
    );

    expect(resultado).toEqual({ usuarioId: '44444444-4444-4444-4444-444444444444' });
    expect(inviteUserByEmail).toHaveBeenCalledWith('nuevo@example.com', expect.anything());
    expect(inserts.some((i) => i.startsWith('INSERT INTO usuario'))).toBe(true);
    expect(inserts.some((i) => i.startsWith('INSERT INTO colaborador_torneo'))).toBe(true);
  });

  it('sin nombreCompleto para alguien nuevo, DATOS_INVALIDOS', async () => {
    mockearDb({ rolEnOrganizacion: 'owner', usuarioExistente: null });
    vi.doMock('@/lib/supabase/admin', () => ({
      obtenerClienteAdmin: () => ({ auth: { admin: { inviteUserByEmail: vi.fn() } } }),
    }));
    const { invitarColaborador } = await import('./invitarColaborador');
    await expect(
      invitarColaborador(
        { torneoId: TORNEO, email: 'nuevo@example.com' },
        contextoCon('usuario-titular'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('invitar a alguien que ya tiene cuenta activa solo lo asigna, sin reenviar nada', async () => {
    mockearDb({
      rolEnOrganizacion: 'owner',
      usuarioExistente: { id: '55555555-5555-5555-5555-555555555555', estado: 'active' },
    });
    const inviteUserByEmail = vi.fn();
    vi.doMock('@/lib/supabase/admin', () => ({
      obtenerClienteAdmin: () => ({ auth: { admin: { inviteUserByEmail } } }),
    }));

    const { invitarColaborador } = await import('./invitarColaborador');
    const resultado = await invitarColaborador(
      { torneoId: TORNEO, email: 'existente@example.com' },
      contextoCon('usuario-titular'),
    );

    expect(resultado).toEqual({ usuarioId: '55555555-5555-5555-5555-555555555555' });
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });

  it('un colaborador no puede invitar a otro colaborador', async () => {
    mockearDb({});
    vi.doMock('@/lib/supabase/admin', () => ({
      obtenerClienteAdmin: () => ({ auth: { admin: { inviteUserByEmail: vi.fn() } } }),
    }));
    const { invitarColaborador } = await import('./invitarColaborador');
    await expect(
      invitarColaborador(
        { torneoId: TORNEO, email: 'x@example.com', nombreCompleto: 'X' },
        contextoCon('usuario-1'),
      ),
    ).rejects.toMatchObject({ codigo: 'SIN_PERMISO' });
  });
  /**
   * El camino que abre el buscador. La dirección real nunca llegó al
   * navegador —el buscador la devuelve tapada—, así que la asignación
   * viaja por `usuarioId`: si volviera por correo, taparlo en pantalla
   * sería decoración.
   */
  it('elegida del buscador: la asigna por usuarioId, sin pedir ni mandar el correo', async () => {
    mockearDb({
      rolEnOrganizacion: 'owner',
      usuarioPorId: {
        id: '66666666-6666-6666-6666-666666666666',
        email: 'hugo@example.com',
        estado: 'active',
      },
    });
    const inviteUserByEmail = vi.fn();
    vi.doMock('@/lib/supabase/admin', () => ({
      obtenerClienteAdmin: () => ({ auth: { admin: { inviteUserByEmail } } }),
    }));

    const { invitarColaborador } = await import('./invitarColaborador');
    const resultado = await invitarColaborador(
      { torneoId: TORNEO, usuarioId: '66666666-6666-6666-6666-666666666666' },
      contextoCon('usuario-titular'),
    );

    expect(resultado).toEqual({ usuarioId: '66666666-6666-6666-6666-666666666666' });
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });

  /** Si todavía no entró, se le reenvía el acceso: el correo sale de la base. */
  it('elegida del buscador y todavía invited: le reenvía el enlace', async () => {
    mockearDb({
      rolEnOrganizacion: 'admin',
      usuarioPorId: {
        id: '66666666-6666-6666-6666-666666666666',
        email: 'hugo@example.com',
        estado: 'invited',
      },
    });
    const inviteUserByEmail = vi.fn().mockResolvedValue({ data: { user: {} }, error: null });
    vi.doMock('@/lib/supabase/admin', () => ({
      obtenerClienteAdmin: () => ({ auth: { admin: { inviteUserByEmail } } }),
    }));

    const { invitarColaborador } = await import('./invitarColaborador');
    await invitarColaborador(
      { torneoId: TORNEO, usuarioId: '66666666-6666-6666-6666-666666666666' },
      contextoCon('usuario-titular'),
    );

    expect(inviteUserByEmail).toHaveBeenCalledWith('hugo@example.com', expect.anything());
  });

  it('con usuarioId que no existe, NO_ENCONTRADO', async () => {
    mockearDb({ rolEnOrganizacion: 'owner', usuarioPorId: null });
    vi.doMock('@/lib/supabase/admin', () => ({
      obtenerClienteAdmin: () => ({ auth: { admin: { inviteUserByEmail: vi.fn() } } }),
    }));
    const { invitarColaborador } = await import('./invitarColaborador');
    await expect(
      invitarColaborador(
        { torneoId: TORNEO, usuarioId: '66666666-6666-6666-6666-666666666666' },
        contextoCon('usuario-titular'),
      ),
    ).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
  });

  /** Con las dos, o con ninguna, no hay forma de saber cuál manda. */
  it.each([
    ['las dos', { email: 'x@example.com', usuarioId: '66666666-6666-6666-6666-666666666666' }],
    ['ninguna', {}],
  ])('con %s formas de decir a quién, DATOS_INVALIDOS', async (_caso, extra) => {
    mockearDb({ rolEnOrganizacion: 'owner' });
    vi.doMock('@/lib/supabase/admin', () => ({
      obtenerClienteAdmin: () => ({ auth: { admin: { inviteUserByEmail: vi.fn() } } }),
    }));
    const { invitarColaborador } = await import('./invitarColaborador');
    await expect(
      invitarColaborador({ torneoId: TORNEO, ...extra }, contextoCon('usuario-titular')),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });
});
