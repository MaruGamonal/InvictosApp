// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import PaginaSolicitudesIngreso from './page';

/**
 * La pantalla a la que lleva "gestionar solicitudes". Cuando el equipo
 * pasó a gestionarse entre todos se abrió el permiso en el servicio y se
 * abrió la pantalla de gestión, pero ésta —que cuelga de aquélla— se
 * quedó con la regla vieja: a la jugadora le mostrábamos el botón y acá
 * la rebotábamos a la ficha. "El botón de gestionar solicitudes no me
 * permite llegar a las solicitudes como jugadora", reportado en vivo.
 *
 * La lección no es la línea: es que esta pantalla no tenía pruebas. Las
 * tiene ahora, y la de invitar también.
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

vi.mock('@/services/equipos/obtenerGestionEquipo', () => ({
  obtenerGestionEquipo: async () => ({
    invitacionesPendientes: [],
    solicitudesPendientes: [
      {
        perfilId: 'perfil-kari',
        nombreVisible: 'Kari Suárez',
        fotoUrl: null,
        ciudad: null,
        fechaSolicitud: new Date('2026-12-01T12:00:00Z').toISOString(),
      },
    ],
    torneoEnCursoQueBloqueaArchivado: null,
  }),
}));

function abrir() {
  return PaginaSolicitudesIngreso({ params: Promise.resolve({ id: 'equipo-1' }) });
}

beforeEach(() => {
  roles.mockReset();
  redirect.mockClear();
});

afterEach(cleanup);

describe('la pantalla de solicitudes de ingreso', () => {
  it('a quien no integra el plantel lo manda a la ficha pública', async () => {
    roles.mockResolvedValue([]);
    await expect(abrir()).rejects.toThrow('redirect:/equipo/equipo-1');
  });

  it.each(['player', 'coach', 'delegate', 'captain'])(
    'un integrante con rol %s llega a las solicitudes',
    async (rol) => {
      roles.mockResolvedValue([rol]);
      const { getByText } = render(await abrir());
      expect(getByText('Solicitudes de ingreso')).toBeTruthy();
      expect(getByText('Kari Suárez')).toBeTruthy();
      expect(redirect).not.toHaveBeenCalled();
    },
  );
});
