import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contexto } from '@/lib/contexto';

const TITULAR: Contexto = {
  usuarioId: 'usuario-1',
  permisos: {},
  esSistema: false,
};
const ORG = '11111111-1111-1111-1111-111111111111';

beforeEach(() => vi.resetModules());

function mockearDb(opciones: {
  rolEnOrganizacion?: string | null;
  personas?: Array<{ id: string; nombre_completo: string; email: string }>;
  dentroDelLimite?: boolean;
}) {
  const consultas: { texto: string; valores: unknown[] }[] = [];
  vi.doMock('@/db/cliente', () => ({
    obtenerPool: () => ({
      query: async (texto: string, valores: unknown[] = []) => {
        consultas.push({ texto: texto.trim(), valores });
        if (texto.includes('FROM miembro_organizacion') && texto.includes('rol')) {
          return {
            rows: opciones.rolEnOrganizacion ? [{ rol: opciones.rolEnOrganizacion }] : [],
          };
        }
        if (texto.includes('FROM usuario u')) return { rows: opciones.personas ?? [] };
        return { rows: [] };
      },
    }),
  }));
  vi.doMock('@/lib/limiteFrecuencia', () => ({
    verificarLimite: async () => opciones.dentroDelLimite ?? true,
  }));
  return consultas;
}

describe('buscarPersonasParaAdministrar', () => {
  /**
   * Buscar no puede estar más abierto que la acción que habilita: esto
   * crea una lista de las cuentas que existen, y sólo el Titular puede
   * nombrar administradores (D-64).
   */
  it('sin el permiso de gestionar administradores, no busca', async () => {
    mockearDb({ rolEnOrganizacion: 'admin' });
    const { buscarPersonasParaAdministrar } = await import('./buscarPersonasParaAdministrar');
    await expect(
      buscarPersonasParaAdministrar({ organizacionId: ORG, texto: 'martinez' }, TITULAR),
    ).rejects.toMatchObject({ codigo: expect.stringMatching(/PERMISO|ADMIN/) });
  });

  /** El correo nunca sale entero: es lo que hace que taparlo signifique algo. */
  it('devuelve el correo tapado y nunca el real', async () => {
    mockearDb({
      rolEnOrganizacion: 'owner',
      personas: [{ id: 'u-9', nombre_completo: 'Lucía Martínez', email: 'lu08martinez@gmail.com' }],
    });
    const { buscarPersonasParaAdministrar } = await import('./buscarPersonasParaAdministrar');
    const { personas } = await buscarPersonasParaAdministrar(
      { organizacionId: ORG, texto: 'martinez' },
      TITULAR,
    );

    expect(personas).toEqual([
      {
        usuarioId: 'u-9',
        nombreCompleto: 'Lucía Martínez',
        emailEnmascarado: 'lu08•••••@gmail.com',
      },
    ]);
    expect(JSON.stringify(personas)).not.toContain('lu08martinez@gmail.com');
  });

  /** Con dos letras se recorre el padrón entero. */
  it('exige al menos tres letras', async () => {
    mockearDb({ rolEnOrganizacion: 'owner' });
    const { buscarPersonasParaAdministrar } = await import('./buscarPersonasParaAdministrar');
    await expect(
      buscarPersonasParaAdministrar({ organizacionId: ORG, texto: 'ma' }, TITULAR),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('pasado el límite de búsquedas, corta', async () => {
    mockearDb({ rolEnOrganizacion: 'owner', dentroDelLimite: false });
    const { buscarPersonasParaAdministrar } = await import('./buscarPersonasParaAdministrar');
    await expect(
      buscarPersonasParaAdministrar({ organizacionId: ORG, texto: 'martinez' }, TITULAR),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  /**
   * Quien ya está en el equipo de trabajo no aparece: invitarlo de
   * nuevo no hace nada, y verlo en la lista invita a intentarlo.
   */
  it('excluye a quien ya es miembro, y acota los resultados', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner', personas: [] });
    const { buscarPersonasParaAdministrar } = await import('./buscarPersonasParaAdministrar');
    await buscarPersonasParaAdministrar({ organizacionId: ORG, texto: 'martinez' }, TITULAR);

    const busqueda = consultas.find((c) => c.texto.includes('FROM usuario u'))!;
    expect(busqueda.texto).toContain('NOT EXISTS');
    expect(busqueda.texto).toContain('miembro_organizacion');
    expect(busqueda.texto).toContain('LIMIT 10');
    expect(busqueda.valores).toEqual([ORG, '%martinez%', 'martinez']);
  });
});
