import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contexto } from '@/lib/contexto';

const QUIEN_ORGANIZA: Contexto = {
  usuarioId: 'usuario-1',
  permisos: {},
  esSistema: false,
};
const TORNEO = '22222222-2222-2222-2222-222222222222';
const ORG = '11111111-1111-1111-1111-111111111111';

beforeEach(() => vi.resetModules());

function mockearDb(opciones: {
  rolEnOrganizacion?: string | null;
  esColaborador?: boolean;
  personas?: Array<{ id: string; nombre_completo: string; email: string }>;
  dentroDelLimite?: boolean;
}) {
  const consultas: { texto: string; valores: unknown[] }[] = [];
  vi.doMock('@/db/cliente', () => ({
    obtenerPool: () => ({
      query: async (texto: string, valores: unknown[] = []) => {
        consultas.push({ texto: texto.trim(), valores });
        if (texto.includes('organizacion_id FROM torneo')) {
          return { rows: [{ organizacion_id: ORG }] };
        }
        if (texto.includes('SELECT rol FROM miembro_organizacion')) {
          return { rows: opciones.rolEnOrganizacion ? [{ rol: opciones.rolEnOrganizacion }] : [] };
        }
        if (texto.includes('FROM colaborador_torneo WHERE')) {
          return { rows: opciones.esColaborador ? [{ '?column?': 1 }] : [] };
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

describe('buscarPersonasParaColaborar', () => {
  /**
   * Buscar no puede estar más abierto que la acción que habilita. Un
   * colaborador puede cargar resultados y **no** puede asignar a otro
   * colaborador (D-32), así que tampoco puede pedir la lista de cuentas
   * que existen.
   */
  it('un colaborador del torneo no puede buscar', async () => {
    mockearDb({ rolEnOrganizacion: null, esColaborador: true });
    const { buscarPersonasParaColaborar } = await import('./buscarPersonasParaColaborar');
    await expect(
      buscarPersonasParaColaborar({ torneoId: TORNEO, texto: 'benitez' }, QUIEN_ORGANIZA),
    ).rejects.toMatchObject({ codigo: 'SIN_PERMISO' });
  });

  it('quien no tiene nada que ver con el torneo, tampoco', async () => {
    mockearDb({ rolEnOrganizacion: null });
    const { buscarPersonasParaColaborar } = await import('./buscarPersonasParaColaborar');
    await expect(
      buscarPersonasParaColaborar({ torneoId: TORNEO, texto: 'benitez' }, QUIEN_ORGANIZA),
    ).rejects.toMatchObject({ codigo: 'SIN_PERMISO' });
  });

  it.each(['owner', 'admin'])('quien organiza (%s) sí busca', async (rol) => {
    mockearDb({
      rolEnOrganizacion: rol,
      personas: [{ id: 'u-7', nombre_completo: 'Hugo Benítez', email: 'hugo.benitez@gmail.com' }],
    });
    const { buscarPersonasParaColaborar } = await import('./buscarPersonasParaColaborar');
    const { personas } = await buscarPersonasParaColaborar(
      { torneoId: TORNEO, texto: 'benitez' },
      QUIEN_ORGANIZA,
    );
    expect(personas).toHaveLength(1);
  });

  /** El correo nunca sale entero: es lo que hace que taparlo signifique algo. */
  it('devuelve el correo tapado y nunca el real', async () => {
    mockearDb({
      rolEnOrganizacion: 'owner',
      personas: [{ id: 'u-7', nombre_completo: 'Hugo Benítez', email: 'hugo.benitez@gmail.com' }],
    });
    const { buscarPersonasParaColaborar } = await import('./buscarPersonasParaColaborar');
    const { personas } = await buscarPersonasParaColaborar(
      { torneoId: TORNEO, texto: 'benitez' },
      QUIEN_ORGANIZA,
    );

    expect(personas).toEqual([
      {
        usuarioId: 'u-7',
        nombreCompleto: 'Hugo Benítez',
        emailEnmascarado: 'hugo•••••@gmail.com',
      },
    ]);
    expect(JSON.stringify(personas)).not.toContain('hugo.benitez@gmail.com');
  });

  it('exige al menos tres letras', async () => {
    mockearDb({ rolEnOrganizacion: 'owner' });
    const { buscarPersonasParaColaborar } = await import('./buscarPersonasParaColaborar');
    await expect(
      buscarPersonasParaColaborar({ torneoId: TORNEO, texto: 'be' }, QUIEN_ORGANIZA),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('pasado el límite de búsquedas, corta', async () => {
    mockearDb({ rolEnOrganizacion: 'owner', dentroDelLimite: false });
    const { buscarPersonasParaColaborar } = await import('./buscarPersonasParaColaborar');
    await expect(
      buscarPersonasParaColaborar({ torneoId: TORNEO, texto: 'benitez' }, QUIEN_ORGANIZA),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  /**
   * Los dos que no tiene sentido ofrecer: el que ya está en la lista de
   * arriba, y quien administra la organización —que ya puede cargar
   * resultados de todos sus torneos, así que asignarlo no haría nada—.
   */
  it('excluye a los colaboradores activos y a quien administra, y acota', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner', personas: [] });
    const { buscarPersonasParaColaborar } = await import('./buscarPersonasParaColaborar');
    await buscarPersonasParaColaborar({ torneoId: TORNEO, texto: 'benitez' }, QUIEN_ORGANIZA);

    const busqueda = consultas.find((c) => c.texto.includes('FROM usuario u'))!;
    expect(busqueda.texto).toContain('colaborador_torneo');
    expect(busqueda.texto).toContain("ct.estado = 'active'");
    expect(busqueda.texto).toContain('miembro_organizacion');
    expect(busqueda.texto).toContain('LIMIT 10');
    expect(busqueda.valores).toEqual([TORNEO, '%benitez%', 'benitez']);
  });
});
