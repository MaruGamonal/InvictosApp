// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import PaginaGestionarEquipo from './page';

/**
 * Esta pantalla no tenía pruebas, y es donde se rompió: cuando el equipo
 * pasó a gestionarse entre todos se abrió el permiso en los servicios
 * —diez pruebas nuevas, todas en verde— y acá siguió decidiendo
 * `esCapitan || roles.includes('delegate')`. El jugador tenía el permiso
 * y no tenía la pantalla: "no veo la opción de gestionar equipo en un
 * equipo en el que estoy como jugador". Lo que no se prueba es lo que se
 * olvida de tocar.
 */

const roles = vi.fn<() => Promise<string[]>>();
const redirect = vi.fn((destino: string) => {
  throw new Error(`redirect:${destino}`);
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/equipo/equipo-1/gestionar',
  redirect: (destino: string) => redirect(destino),
  notFound: () => {
    throw new Error('notFound');
  },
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

vi.mock('@/services/equipos/obtenerEquipoPublico', () => ({
  obtenerEquipoPublico: async () => ({
    nombre: 'Defemi Bordo',
    categoriaGenero: 'female',
    modalidadHabitual: 'f5',
    ciudad: { id: 'ciudad-1', nombre: 'Rosario' },
    escudoUrl: null,
    plantel: [
      {
        perfilId: 'perfil-yo',
        nombreVisible: 'Ana',
        fotoUrl: null,
        rolesEquipo: ['player'],
      },
      {
        perfilId: 'perfil-kari',
        nombreVisible: 'Kari',
        fotoUrl: null,
        rolesEquipo: ['captain'],
      },
      {
        perfilId: 'perfil-bruno',
        nombreVisible: 'Bruno',
        fotoUrl: null,
        rolesEquipo: ['player'],
      },
    ],
  }),
}));

vi.mock('@/services/equipos/obtenerGestionEquipo', () => ({
  obtenerGestionEquipo: async () => ({
    invitacionesPendientes: [],
    solicitudesPendientes: [],
    torneoEnCursoQueBloqueaArchivado: null,
  }),
}));

vi.mock('@/app/torneos/_datos', () => ({
  listarCiudadesCacheado: async () => [],
}));

function abrir() {
  return PaginaGestionarEquipo({ params: Promise.resolve({ id: 'equipo-1' }) });
}

beforeEach(() => {
  roles.mockReset();
  redirect.mockClear();
});

afterEach(cleanup);

describe('la pantalla de gestión del equipo', () => {
  it('a quien no integra el plantel lo manda a la ficha pública', async () => {
    roles.mockResolvedValue([]);
    await expect(abrir()).rejects.toThrow('redirect:/equipo/equipo-1');
  });

  /**
   * La pantalla entera, no una reducida: editar los datos, invitar y las
   * solicitudes de ingreso son de cualquier integrante.
   */
  it.each(['player', 'coach', 'delegate', 'captain'])(
    'a un integrante con rol %s le da la gestión completa',
    async (rol) => {
      roles.mockResolvedValue([rol]);
      const { getByRole, getByText, queryByText } = render(await abrir());

      expect(getByText('Datos del equipo')).toBeTruthy();
      expect(getByRole('link', { name: '+ Invitar integrante' })).toHaveAttribute(
        'href',
        '/equipo/equipo-1/gestionar/invitar',
      );
      expect(getByRole('textbox', { name: /Nombre/ })).toBeTruthy();
      expect(queryByText(/Quien lleva el equipo/)).toBeNull();
    },
  );

  it.each([
    ['player', false],
    ['coach', false],
    ['delegate', true],
    ['captain', true],
  ])('la × para quitar a otro integrante: %s → %s', async (rol, puede) => {
    roles.mockResolvedValue([rol]);
    const { queryByTitle } = render(await abrir());
    expect(Boolean(queryByTitle('Quitar a Bruno del plantel'))).toBe(puede);
  });

  /** Designar roles sigue siendo del capitán (`accion_de_capitan`). */
  it.each([
    ['player', false],
    ['delegate', false],
    ['captain', true],
  ])('"Más opciones" para designar roles: %s → %s', async (rol, puede) => {
    roles.mockResolvedValue([rol]);
    const { queryAllByText } = render(await abrir());
    expect(queryAllByText('Más opciones').length > 0).toBe(puede);
  });

  /** Archivar el equipo también. */
  it.each([
    ['player', false],
    ['delegate', false],
    ['captain', true],
  ])('archivar el equipo: %s → %s', async (rol, puede) => {
    roles.mockResolvedValue([rol]);
    const { queryByRole } = render(await abrir());
    expect(Boolean(queryByRole('button', { name: 'Archivar este equipo' }))).toBe(puede);
  });

  /**
   * Irse del equipo tiene que seguir estando: era lo único que la
   * pantalla reducida ofrecía. El capitán no se va sin pasar antes la
   * capitanía, así que a él no se le ofrece.
   */
  it.each([
    ['player', true],
    ['coach', true],
    ['delegate', true],
    ['captain', false],
  ])('el botón para dejar el equipo: %s → %s', async (rol, puede) => {
    roles.mockResolvedValue([rol]);
    const { queryByRole } = render(await abrir());
    expect(Boolean(queryByRole('button', { name: 'Dejar equipo' }))).toBe(puede);
  });
});
