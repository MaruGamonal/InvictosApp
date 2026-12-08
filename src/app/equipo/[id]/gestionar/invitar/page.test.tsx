// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import PaginaInvitarIntegrante from './page';

/**
 * Hermana de la de solicitudes, y con el mismo portazo: la gestión le
 * ofrece "+ Invitar integrante" a todo el plantel y esta pantalla sólo
 * dejaba pasar a capitán y delegado. No llegó a reportarse porque la de
 * solicitudes se reportó primero; es la misma línea, copiada.
 */

const roles = vi.fn<() => Promise<string[]>>();
const redirect = vi.fn((destino: string) => {
  throw new Error(`redirect:${destino}`);
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: (destino: string) => redirect(destino),
}));

vi.mock('@/lib/contexto', () => ({
  construirContexto: async () => ({ usuarioId: 'usuario-1' }),
}));

vi.mock('@/services/identidad/obtenerMiPerfil', () => ({
  obtenerMiPerfil: async () => ({ id: 'perfil-yo', nombreVisible: 'Ana' }),
}));

vi.mock('@/lib/permisos', () => ({
  obtenerRolesEnEquipo: () => roles(),
}));

function abrir() {
  return PaginaInvitarIntegrante({ params: Promise.resolve({ id: 'equipo-1' }) });
}

beforeEach(() => {
  roles.mockReset();
  redirect.mockClear();
});

afterEach(cleanup);

describe('la pantalla de invitar integrante', () => {
  it('a quien no integra el plantel lo manda a la ficha pública', async () => {
    roles.mockResolvedValue([]);
    await expect(abrir()).rejects.toThrow('redirect:/equipo/equipo-1');
  });

  it.each(['player', 'coach', 'delegate', 'captain'])(
    'un integrante con rol %s puede invitar',
    async (rol) => {
      roles.mockResolvedValue([rol]);
      const { getByText } = render(await abrir());
      expect(getByText('Invitar integrante')).toBeTruthy();
      expect(redirect).not.toHaveBeenCalled();
    },
  );
});
