import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contexto } from '@/lib/contexto';

const contextoCon = (usuarioId: string | null): Contexto => ({
  usuarioId,
  permisos: {},
  esSistema: false,
});

const PARTIDO = '11111111-1111-1111-1111-111111111111';
const TORNEO = '22222222-2222-2222-2222-222222222222';
const ORG = '33333333-3333-3333-3333-333333333333';
const EQUIPO_A = '44444444-4444-4444-4444-444444444444';
const EQUIPO_B = '55555555-5555-5555-5555-555555555555';
const GRUPO = '66666666-6666-6666-6666-666666666666';
const PERFIL_CAPITAN_A = '77777777-7777-7777-7777-777777777777';
const PERFIL_JUGADOR = '88888888-8888-8888-8888-888888888888';
const PERFIL_DT = '99999999-9999-9999-9999-999999999999';

const notificarMock = vi.fn(async () => {});

beforeEach(() => {
  vi.resetModules();
  notificarMock.mockClear();
  vi.doMock('@/services/notificaciones/notificar', () => ({ notificar: notificarMock }));
});

function mockearDb(opciones: {
  rolEnOrganizacion?: 'owner' | 'admin';
  esColaborador?: boolean;
  esCapitanDe?: string | null;
  estadoPartido?: string;
  golesLocalPrevios?: number | null;
  golesVisitantePrevios?: number | null;
  version?: number;
  grupoId?: string | null;
  torneoEstado?: string;
  puntosVictoria?: number;
  puntosEmpate?: number;
  puntosDerrota?: number;
  updateAfectaCeroFilas?: boolean;
  elegibles?: Array<{ perfil_id: string; equipo_id: string; rol_en_torneo: string }>;
  eventosPrevios?: Array<{ perfil_id: string; equipo_id: string; tipo_evento: string }>;
  alineacionPrevia?: Array<{ perfil_id: string; equipo_id: string }>;
  elegiblePotm?: 'player' | 'coach' | 'delegate' | null;
  soloOrganizadorCargaResultados?: boolean;
}) {
  const consultasCliente: { texto: string; valores: unknown[] }[] = [];
  vi.doMock('@/db/cliente', () => ({
    obtenerPool: () => ({
      query: async (texto: string, valores: unknown[] = []) => {
        const t = texto.trim();
        if (t.startsWith('SELECT p.torneo_id')) {
          return {
            rows: [
              {
                torneo_id: TORNEO,
                grupo_id: opciones.grupoId === undefined ? GRUPO : opciones.grupoId,
                equipo_local_id: EQUIPO_A,
                equipo_visitante_id: EQUIPO_B,
                estado: opciones.estadoPartido ?? 'scheduled',
                goles_local: opciones.golesLocalPrevios ?? null,
                goles_visitante: opciones.golesVisitantePrevios ?? null,
                version: opciones.version ?? 1,
                torneo_estado: opciones.torneoEstado ?? 'in_progress',
                puntos_victoria: opciones.puntosVictoria ?? 3,
                puntos_empate: opciones.puntosEmpate ?? 1,
                puntos_derrota: opciones.puntosDerrota ?? 0,
                solo_organizador_carga_resultados: opciones.soloOrganizadorCargaResultados ?? false,
              },
            ],
          };
        }
        if (t.includes('organizacion_id FROM torneo')) {
          return { rows: [{ organizacion_id: ORG }] };
        }
        if (t.includes('FROM miembro_organizacion')) {
          return { rows: opciones.rolEnOrganizacion ? [{ rol: opciones.rolEnOrganizacion }] : [] };
        }
        if (t.includes('FROM colaborador_torneo')) {
          return { rows: opciones.esColaborador ? [{}] : [] };
        }
        if (t.startsWith('SELECT id FROM perfil_deportivo')) {
          return { rows: opciones.esCapitanDe ? [{ id: PERFIL_CAPITAN_A }] : [] };
        }
        if (t.includes('rol_equipo FROM integrante_equipo')) {
          const equipoId = valores[1];
          const capitanea = opciones.esCapitanDe && equipoId === opciones.esCapitanDe;
          return { rows: capitanea ? [{ rol_equipo: 'captain' }] : [] };
        }
        if (t.includes('pd.usuario_id') && t.includes('ie.rol_equipo IN')) {
          return {
            rows: [{ usuario_id: 'usuario-capitan-a' }, { usuario_id: 'usuario-capitan-b' }],
          };
        }
        if (t.startsWith('SELECT perfil_id, equipo_id, rol_en_torneo FROM integrante_habilitado')) {
          return { rows: opciones.elegibles ?? [] };
        }
        if (t.startsWith('SELECT rol_en_torneo FROM integrante_habilitado')) {
          return {
            rows:
              opciones.elegiblePotm === undefined || opciones.elegiblePotm === null
                ? []
                : [{ rol_en_torneo: opciones.elegiblePotm }],
          };
        }
        return { rows: [] };
      },
      connect: async () => ({
        query: async (texto: string, valores: unknown[] = []) => {
          const t = texto.trim();
          consultasCliente.push({ texto: t, valores });
          if (t.startsWith('UPDATE partido')) {
            if (opciones.updateAfectaCeroFilas) return { rows: [] };
            return { rows: [{ version: (opciones.version ?? 1) + 1 }] };
          }
          if (t.startsWith('SELECT perfil_id, equipo_id, tipo_evento FROM evento_partido')) {
            return { rows: opciones.eventosPrevios ?? [] };
          }
          if (t.startsWith('SELECT perfil_id, equipo_id FROM alineacion_partido')) {
            return { rows: opciones.alineacionPrevia ?? [] };
          }
          return { rows: [] };
        },
        release: () => {},
      }),
    }),
  }));
  return consultasCliente;
}

describe('cargarResultado', () => {
  it('el organizador carga 2 a 1: en una sola operación queda played + confirmed', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner' });
    const { cargarResultado } = await import('./cargarResultado');

    const resultado = await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 2, golesVisitante: 1 },
      contextoCon('usuario-organizador'),
    );

    expect(resultado).toEqual({
      estado: 'played',
      estadoResultado: 'confirmed',
      golesLocal: 2,
      golesVisitante: 1,
      penalesLocal: null,
      penalesVisitante: null,
      version: 2,
    });
    expect(consultas[0]!.texto).toBe('BEGIN');
    const update = consultas.find((c) => c.texto.startsWith('UPDATE partido'));
    expect(update?.texto).toContain("estado = 'played'");
    expect(update?.valores).toEqual([
      PARTIDO,
      2,
      1,
      'confirmed',
      'usuario-organizador',
      null,
      null,
      1,
    ]);
    expect(consultas.at(-1)!.texto).toBe('COMMIT');
    expect(notificarMock).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: 'result_published' }),
      expect.anything(),
    );
  });

  it('al cargar un resultado, avisa a quien sigue cualquiera de los dos equipos, no solo al torneo', async () => {
    mockearDb({ rolEnOrganizacion: 'owner' });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 2, golesVisitante: 1 },
      contextoCon('usuario-organizador'),
    );

    expect(notificarMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'result_published',
        destinatarios: expect.objectContaining({
          seguidoresDe: expect.arrayContaining([
            { tipoSeguido: 'team', entidadId: EQUIPO_A },
            { tipoSeguido: 'team', entidadId: EQUIPO_B },
          ]),
        }),
      }),
      expect.anything(),
    );
  });

  it('un colaborador asignado también carga como confirmed', async () => {
    mockearDb({ esColaborador: true });
    const { cargarResultado } = await import('./cargarResultado');
    const resultado = await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 1, golesVisitante: 0 },
      contextoCon('usuario-colaborador'),
    );
    expect(resultado.estadoResultado).toBe('confirmed');
  });

  it('el capitán de uno de los equipos carga: queda loaded, no confirmed', async () => {
    mockearDb({ esCapitanDe: EQUIPO_A });
    const { cargarResultado } = await import('./cargarResultado');

    const resultado = await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 1, golesVisitante: 1 },
      contextoCon('usuario-capitan'),
    );

    expect(resultado.estadoResultado).toBe('loaded');
    expect(notificarMock).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: 'result_pending_confirmation' }),
      expect.anything(),
    );
  });

  /**
   * `solo_organizador_carga_resultados` (`06`, D-07b) era un parámetro
   * que el organizador podía configurar y que **nadie leía**: viajaba
   * por `crearTorneo` y `actualizarTorneo`, se copiaba al crear una
   * división, y no cambiaba nada. Un capitán cargaba igual.
   */
  it('con la regla puesta, el capitán no puede cargar', async () => {
    mockearDb({ esCapitanDe: EQUIPO_A, soloOrganizadorCargaResultados: true });
    const { cargarResultado } = await import('./cargarResultado');

    await expect(
      cargarResultado(
        { partidoId: PARTIDO, version: 1, golesLocal: 1, golesVisitante: 1 },
        contextoCon('usuario-capitan'),
      ),
    ).rejects.toMatchObject({ codigo: 'SOLO_ORGANIZADOR_CARGA_RESULTADOS' });
  });

  /** La regla es sobre los capitanes, no sobre quien organiza. */
  it('con la regla puesta, el organizador carga igual', async () => {
    mockearDb({ rolEnOrganizacion: 'owner', soloOrganizadorCargaResultados: true });
    const { cargarResultado } = await import('./cargarResultado');

    const resultado = await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 1, golesVisitante: 0 },
      contextoCon('usuario-owner'),
    );
    expect(resultado.estadoResultado).toBe('confirmed');
  });

  it('carga fresca 2-1: aplica el efecto completo a la posición de los dos equipos', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner' });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 2, golesVisitante: 1 },
      contextoCon('usuario-organizador'),
    );

    const inserts = consultas.filter((c) => c.texto.startsWith('INSERT INTO posicion'));
    expect(inserts).toHaveLength(2);
    const [local, visitante] = inserts;
    // grupoId, equipoId, puntos, partidosJugados, ganados, empatados, perdidos, golesFavor, golesContra, diferenciaGol
    expect(local!.valores).toEqual([GRUPO, EQUIPO_A, 3, 1, 1, 0, 0, 2, 1, 1]);
    expect(visitante!.valores).toEqual([GRUPO, EQUIPO_B, 0, 1, 0, 0, 1, 1, 2, -1]);
  });

  it('corrección 2-1 -> 2-2: revierte el efecto anterior y aplica el nuevo, no dos operaciones', async () => {
    const consultas = mockearDb({
      rolEnOrganizacion: 'owner',
      estadoPartido: 'played',
      golesLocalPrevios: 2,
      golesVisitantePrevios: 1,
      version: 3,
    });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      { partidoId: PARTIDO, version: 3, golesLocal: 2, golesVisitante: 2 },
      contextoCon('usuario-organizador'),
    );

    const inserts = consultas.filter((c) => c.texto.startsWith('INSERT INTO posicion'));
    const [local, visitante] = inserts;
    // nuevo empate (1pt) - anterior victoria (3pt) = -2; partidos_jugados neto 0
    expect(local!.valores).toEqual([GRUPO, EQUIPO_A, -2, 0, -1, 1, 0, 0, 1, -1]);
    // nuevo empate (1pt) - anterior derrota (0pt) = +1; partidos_jugados neto 0
    expect(visitante!.valores).toEqual([GRUPO, EQUIPO_B, 1, 0, 0, 1, -1, 1, 0, 1]);
  });

  it('torneo configurado en 2/1/0: el ganador suma dos puntos, no tres', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner', puntosVictoria: 2 });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 3, golesVisitante: 0 },
      contextoCon('usuario-organizador'),
    );

    const local = consultas.find(
      (c) => c.texto.startsWith('INSERT INTO posicion') && c.valores[1] === EQUIPO_A,
    );
    expect(local!.valores[2]).toBe(2);
  });

  it('partido de eliminación directa (sin grupo): no toca posicion', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner', grupoId: null });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 1, golesVisitante: 0 },
      contextoCon('usuario-organizador'),
    );

    expect(consultas.some((c) => c.texto.startsWith('INSERT INTO posicion'))).toBe(false);
  });

  it('version distinta a la vigente: CONFLICTO_DE_VERSION con el resultado actual', async () => {
    mockearDb({
      rolEnOrganizacion: 'owner',
      version: 5,
      estadoPartido: 'played',
      golesLocalPrevios: 2,
      golesVisitantePrevios: 1,
    });
    const { cargarResultado } = await import('./cargarResultado');

    const error = await cargarResultado(
      { partidoId: PARTIDO, version: 4, golesLocal: 1, golesVisitante: 1 },
      contextoCon('usuario-organizador'),
    ).catch((e) => e);

    expect(error.codigo).toBe('CONFLICTO_DE_VERSION');
    expect(error.detalle).toMatchObject({ version: 5, golesLocal: 2, golesVisitante: 1 });
  });

  it('otra escritura gana la carrera entre la lectura y el UPDATE: CONFLICTO_DE_VERSION, y se revierte', async () => {
    // Las dos lecturas previas (el SELECT y la verificación de versión)
    // vieron la misma versión que la carga que está por mandarse — el
    // mock la deja pasar hasta acá a propósito — pero el propio UPDATE,
    // con `AND version = $version` en el WHERE, no afecta ninguna fila:
    // alguien más ya escribió antes. Es la carrera real que un mock que
    // siempre "acepta" el UPDATE nunca puede reproducir.
    const consultas = mockearDb({ rolEnOrganizacion: 'owner', updateAfectaCeroFilas: true });
    const { cargarResultado } = await import('./cargarResultado');

    const error = await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 2, golesVisitante: 1 },
      contextoCon('usuario-organizador'),
    ).catch((e) => e);

    expect(error.codigo).toBe('CONFLICTO_DE_VERSION');
    expect(consultas.at(-1)!.texto).toBe('ROLLBACK');
    expect(consultas.some((c) => c.texto.startsWith('INSERT INTO posicion'))).toBe(false);
  });

  it('torneo que no está in_progress: TORNEO_NO_EN_CURSO', async () => {
    mockearDb({ rolEnOrganizacion: 'owner', torneoEstado: 'registration_closed' });
    const { cargarResultado } = await import('./cargarResultado');
    await expect(
      cargarResultado(
        { partidoId: PARTIDO, version: 1, golesLocal: 1, golesVisitante: 0 },
        contextoCon('usuario-organizador'),
      ),
    ).rejects.toMatchObject({ codigo: 'TORNEO_NO_EN_CURSO' });
  });

  it('partido cancelado: DATOS_INVALIDOS', async () => {
    mockearDb({ rolEnOrganizacion: 'owner', estadoPartido: 'cancelled' });
    const { cargarResultado } = await import('./cargarResultado');
    await expect(
      cargarResultado(
        { partidoId: PARTIDO, version: 1, golesLocal: 1, golesVisitante: 0 },
        contextoCon('usuario-organizador'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('quien no es capitán de ninguno de los dos equipos ni organizador: SIN_PERMISO', async () => {
    mockearDb({});
    const { cargarResultado } = await import('./cargarResultado');
    await expect(
      cargarResultado(
        { partidoId: PARTIDO, version: 1, golesLocal: 1, golesVisitante: 0 },
        contextoCon('usuario-cualquiera'),
      ),
    ).rejects.toMatchObject({ codigo: 'SIN_PERMISO' });
  });

  it('una falla en medio de la transacción no deja nada modificado (rollback)', async () => {
    vi.doMock('@/db/cliente', () => ({
      obtenerPool: () => ({
        query: async (texto: string) => {
          if (texto.trim().startsWith('SELECT p.torneo_id')) {
            return {
              rows: [
                {
                  torneo_id: TORNEO,
                  grupo_id: GRUPO,
                  equipo_local_id: EQUIPO_A,
                  equipo_visitante_id: EQUIPO_B,
                  estado: 'scheduled',
                  goles_local: null,
                  goles_visitante: null,
                  version: 1,
                  torneo_estado: 'in_progress',
                  puntos_victoria: 3,
                  puntos_empate: 1,
                  puntos_derrota: 0,
                },
              ],
            };
          }
          if (texto.includes('organizacion_id FROM torneo'))
            return { rows: [{ organizacion_id: ORG }] };
          if (texto.includes('FROM miembro_organizacion')) return { rows: [{ rol: 'owner' }] };
          return { rows: [] };
        },
        connect: async () => {
          const consultas: string[] = [];
          return {
            query: async (texto: string) => {
              const t = texto.trim();
              consultas.push(t);
              if (t.startsWith('UPDATE partido')) {
                throw new Error('falla simulada de conexión');
              }
              return { rows: [] };
            },
            release: () => {},
          };
        },
      }),
    }));
    const { cargarResultado } = await import('./cargarResultado');
    await expect(
      cargarResultado(
        { partidoId: PARTIDO, version: 1, golesLocal: 2, golesVisitante: 1 },
        contextoCon('usuario-organizador'),
      ),
    ).rejects.toThrow('falla simulada de conexión');
  });

  /**
   * UC-38 — La alineación es lo que hace existir `partidos_jugados`,
   * una columna que estaba en el esquema desde el principio y que nadie
   * escribía.
   */
  it('UC-38: la alineación se guarda y acredita un partido jugado a cada uno', async () => {
    const consultas = mockearDb({
      rolEnOrganizacion: 'owner',
      elegibles: [
        { perfil_id: PERFIL_JUGADOR, equipo_id: EQUIPO_A, rol_en_torneo: 'player' },
        { perfil_id: PERFIL_CAPITAN_A, equipo_id: EQUIPO_A, rol_en_torneo: 'player' },
      ],
    });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      {
        partidoId: PARTIDO,
        version: 1,
        golesLocal: 2,
        golesVisitante: 1,
        alineaciones: [
          { perfilId: PERFIL_JUGADOR, equipoId: EQUIPO_A },
          { perfilId: PERFIL_CAPITAN_A, equipoId: EQUIPO_A, fueTitular: false },
        ],
      },
      contextoCon('usuario-organizador'),
    );

    const inserts = consultas.filter((c) => c.texto.startsWith('INSERT INTO alineacion_partido'));
    expect(inserts).toHaveLength(2);
    expect(inserts[0]!.valores).toEqual([PARTIDO, EQUIPO_A, PERFIL_JUGADOR, true]);
    // Suplente que entró: también jugó, y se distingue para poder mostrarlo.
    expect(inserts[1]!.valores).toEqual([PARTIDO, EQUIPO_A, PERFIL_CAPITAN_A, false]);

    const estadisticas = consultas.filter((c) =>
      c.texto.startsWith('INSERT INTO estadistica_jugador'),
    );
    expect(estadisticas).toHaveLength(2);
    // El cuarto parámetro es `partidos_jugados`: uno a cada uno.
    expect(estadisticas[0]!.valores).toEqual([TORNEO, PERFIL_JUGADOR, EQUIPO_A, 1, 0, 0, 0]);
  });

  /** Corregir la alineación tiene que descontar a quien ya no está. */
  it('UC-38: al corregir la alineación, descuenta al que salió y suma al que entró', async () => {
    const consultas = mockearDb({
      rolEnOrganizacion: 'owner',
      alineacionPrevia: [{ perfil_id: PERFIL_CAPITAN_A, equipo_id: EQUIPO_A }],
      elegibles: [{ perfil_id: PERFIL_JUGADOR, equipo_id: EQUIPO_A, rol_en_torneo: 'player' }],
    });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      {
        partidoId: PARTIDO,
        version: 1,
        golesLocal: 2,
        golesVisitante: 1,
        alineaciones: [{ perfilId: PERFIL_JUGADOR, equipoId: EQUIPO_A }],
      },
      contextoCon('usuario-organizador'),
    );

    const estadisticas = consultas.filter((c) =>
      c.texto.startsWith('INSERT INTO estadistica_jugador'),
    );
    const porPerfil = new Map(estadisticas.map((c) => [c.valores[1], c.valores[3]]));
    expect(porPerfil.get(PERFIL_CAPITAN_A)).toBe(-1);
    expect(porPerfil.get(PERFIL_JUGADOR)).toBe(1);
  });

  /**
   * Goles y alineación en el mismo movimiento se acumulan sobre el mismo
   * delta: una sola escritura por persona, no dos.
   */
  it('UC-38: con goles y alineación juntos, escribe una sola vez por persona', async () => {
    const consultas = mockearDb({
      rolEnOrganizacion: 'owner',
      elegibles: [{ perfil_id: PERFIL_JUGADOR, equipo_id: EQUIPO_A, rol_en_torneo: 'player' }],
    });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      {
        partidoId: PARTIDO,
        version: 1,
        golesLocal: 2,
        golesVisitante: 1,
        eventos: [{ perfilId: PERFIL_JUGADOR, equipoId: EQUIPO_A, tipoEvento: 'goal' }],
        alineaciones: [{ perfilId: PERFIL_JUGADOR, equipoId: EQUIPO_A }],
      },
      contextoCon('usuario-organizador'),
    );

    const estadisticas = consultas.filter((c) =>
      c.texto.startsWith('INSERT INTO estadistica_jugador'),
    );
    expect(estadisticas).toHaveLength(1);
    expect(estadisticas[0]!.valores).toEqual([TORNEO, PERFIL_JUGADOR, EQUIPO_A, 1, 1, 0, 0]);
  });

  it('UC-38: no deja alinear a quien no está habilitado como jugador', async () => {
    mockearDb({
      rolEnOrganizacion: 'owner',
      elegibles: [{ perfil_id: PERFIL_DT, equipo_id: EQUIPO_A, rol_en_torneo: 'coach' }],
    });
    const { cargarResultado } = await import('./cargarResultado');

    await expect(
      cargarResultado(
        {
          partidoId: PARTIDO,
          version: 1,
          golesLocal: 2,
          golesVisitante: 1,
          alineaciones: [{ perfilId: PERFIL_DT, equipoId: EQUIPO_A }],
        },
        contextoCon('usuario-organizador'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('UC-38: no deja alinear a alguien de un equipo que no juega este partido', async () => {
    mockearDb({ rolEnOrganizacion: 'owner', elegibles: [] });
    const { cargarResultado } = await import('./cargarResultado');

    await expect(
      cargarResultado(
        {
          partidoId: PARTIDO,
          version: 1,
          golesLocal: 2,
          golesVisitante: 1,
          alineaciones: [
            { perfilId: PERFIL_JUGADOR, equipoId: '00000000-0000-0000-0000-000000000000' },
          ],
        },
        contextoCon('usuario-organizador'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('UC-38: la misma persona dos veces en la alineación se rechaza con un mensaje propio', async () => {
    mockearDb({
      rolEnOrganizacion: 'owner',
      elegibles: [{ perfil_id: PERFIL_JUGADOR, equipo_id: EQUIPO_A, rol_en_torneo: 'player' }],
    });
    const { cargarResultado } = await import('./cargarResultado');

    await expect(
      cargarResultado(
        {
          partidoId: PARTIDO,
          version: 1,
          golesLocal: 2,
          golesVisitante: 1,
          alineaciones: [
            { perfilId: PERFIL_JUGADOR, equipoId: EQUIPO_A },
            { perfilId: PERFIL_JUGADOR, equipoId: EQUIPO_A },
          ],
        },
        contextoCon('usuario-organizador'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  /** Sin `alineaciones` en la entrada no se toca nada: corregir un marcador no borra quién jugó. */
  it('UC-38: corregir el marcador sin mandar alineación no la borra', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner' });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 3, golesVisitante: 1 },
      contextoCon('usuario-organizador'),
    );

    expect(consultas.some((c) => c.texto.startsWith('DELETE FROM alineacion_partido'))).toBe(false);
  });

  it('T30: gol de un jugador habilitado, escribe el evento y acredita estadistica_jugador', async () => {
    const consultas = mockearDb({
      rolEnOrganizacion: 'owner',
      elegibles: [{ perfil_id: PERFIL_JUGADOR, equipo_id: EQUIPO_A, rol_en_torneo: 'player' }],
    });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      {
        partidoId: PARTIDO,
        version: 1,
        golesLocal: 1,
        golesVisitante: 0,
        eventos: [{ perfilId: PERFIL_JUGADOR, equipoId: EQUIPO_A, tipoEvento: 'goal' }],
      },
      contextoCon('usuario-organizador'),
    );

    const insertEvento = consultas.find((c) => c.texto.startsWith('INSERT INTO evento_partido'));
    expect(insertEvento?.valores).toEqual([
      PARTIDO,
      PERFIL_JUGADOR,
      EQUIPO_A,
      'goal',
      null,
      'usuario-organizador',
    ]);
    const insertEstadistica = consultas.find((c) =>
      c.texto.startsWith('INSERT INTO estadistica_jugador'),
    );
    expect(insertEstadistica?.valores).toEqual([TORNEO, PERFIL_JUGADOR, EQUIPO_A, 0, 1, 0, 0]);
  });

  it('T30: tarjeta amarilla al cuerpo técnico se acepta, pero un gol no', async () => {
    const consultas = mockearDb({
      rolEnOrganizacion: 'owner',
      elegibles: [{ perfil_id: PERFIL_DT, equipo_id: EQUIPO_A, rol_en_torneo: 'coach' }],
    });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      {
        partidoId: PARTIDO,
        version: 1,
        golesLocal: 0,
        golesVisitante: 0,
        eventos: [{ perfilId: PERFIL_DT, equipoId: EQUIPO_A, tipoEvento: 'yellow_card' }],
      },
      contextoCon('usuario-organizador'),
    );
    const insertEstadistica = consultas.find((c) =>
      c.texto.startsWith('INSERT INTO estadistica_jugador'),
    );
    expect(insertEstadistica?.valores).toEqual([TORNEO, PERFIL_DT, EQUIPO_A, 0, 0, 1, 0]);

    mockearDb({
      rolEnOrganizacion: 'owner',
      elegibles: [{ perfil_id: PERFIL_DT, equipo_id: EQUIPO_A, rol_en_torneo: 'coach' }],
    });
    await expect(
      cargarResultado(
        {
          partidoId: PARTIDO,
          version: 1,
          golesLocal: 0,
          golesVisitante: 0,
          eventos: [{ perfilId: PERFIL_DT, equipoId: EQUIPO_A, tipoEvento: 'goal' }],
        },
        contextoCon('usuario-organizador'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('T30: gol atribuido a alguien fuera de la lista de buena fe, DATOS_INVALIDOS y no arranca la transacción', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner', elegibles: [] });
    const { cargarResultado } = await import('./cargarResultado');

    await expect(
      cargarResultado(
        {
          partidoId: PARTIDO,
          version: 1,
          golesLocal: 1,
          golesVisitante: 0,
          eventos: [{ perfilId: PERFIL_JUGADOR, equipoId: EQUIPO_A, tipoEvento: 'goal' }],
        },
        contextoCon('usuario-organizador'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    expect(consultas.some((c) => c.texto === 'BEGIN')).toBe(false);
  });

  it('T30: corrección de planilla revierte el evento anterior y aplica el nuevo en la misma transacción', async () => {
    const consultas = mockearDb({
      rolEnOrganizacion: 'owner',
      estadoPartido: 'played',
      golesLocalPrevios: 1,
      golesVisitantePrevios: 0,
      version: 2,
      elegibles: [{ perfil_id: PERFIL_JUGADOR, equipo_id: EQUIPO_A, rol_en_torneo: 'player' }],
      eventosPrevios: [{ perfil_id: PERFIL_JUGADOR, equipo_id: EQUIPO_A, tipo_evento: 'goal' }],
    });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      {
        partidoId: PARTIDO,
        version: 2,
        golesLocal: 1,
        golesVisitante: 0,
        eventos: [{ perfilId: PERFIL_JUGADOR, equipoId: EQUIPO_A, tipoEvento: 'yellow_card' }],
      },
      contextoCon('usuario-organizador'),
    );

    expect(consultas.some((c) => c.texto.startsWith('DELETE FROM evento_partido'))).toBe(true);
    const insertEstadistica = consultas.find((c) =>
      c.texto.startsWith('INSERT INTO estadistica_jugador'),
    );
    // se revierte el gol anterior (-1) y se acredita la amarilla nueva (+1): un único delta neto.
    // El 0 de adelante son los partidos: sin `alineaciones` en la entrada, no se tocan.
    expect(insertEstadistica?.valores).toEqual([TORNEO, PERFIL_JUGADOR, EQUIPO_A, 0, -1, 1, 0]);
  });

  it('T30: eventos indefinido no toca la planilla existente', async () => {
    const consultas = mockearDb({
      rolEnOrganizacion: 'owner',
      estadoPartido: 'played',
      golesLocalPrevios: 1,
      golesVisitantePrevios: 0,
      version: 2,
    });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      { partidoId: PARTIDO, version: 2, golesLocal: 2, golesVisitante: 0 },
      contextoCon('usuario-organizador'),
    );

    expect(consultas.some((c) => c.texto.includes('evento_partido'))).toBe(false);
    expect(consultas.some((c) => c.texto.includes('estadistica_jugador'))).toBe(false);
  });

  it('elige jugador del partido: un jugador elegible de alguno de los dos equipos se guarda', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner', elegiblePotm: 'player' });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      {
        partidoId: PARTIDO,
        version: 1,
        golesLocal: 2,
        golesVisitante: 1,
        jugadorDelPartidoPerfilId: PERFIL_JUGADOR,
      },
      contextoCon('usuario-organizador'),
    );

    const update = consultas.find((c) => c.texto.startsWith('UPDATE partido'));
    expect(update?.texto).toContain('jugador_del_partido_perfil_id = $8');
    expect(update?.valores).toEqual([
      PARTIDO,
      2,
      1,
      'confirmed',
      'usuario-organizador',
      null,
      null,
      PERFIL_JUGADOR,
      1,
    ]);
  });

  it('jugador del partido fuera de la lista de buena fe de los dos equipos: DATOS_INVALIDOS, no arranca la transacción', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner', elegiblePotm: null });
    const { cargarResultado } = await import('./cargarResultado');

    await expect(
      cargarResultado(
        {
          partidoId: PARTIDO,
          version: 1,
          golesLocal: 1,
          golesVisitante: 0,
          jugadorDelPartidoPerfilId: PERFIL_JUGADOR,
        },
        contextoCon('usuario-organizador'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    expect(consultas.some((c) => c.texto === 'BEGIN')).toBe(false);
  });

  it('un DT (no jugador) no puede ser elegido jugador del partido', async () => {
    mockearDb({ rolEnOrganizacion: 'owner', elegiblePotm: 'coach' });
    const { cargarResultado } = await import('./cargarResultado');

    await expect(
      cargarResultado(
        {
          partidoId: PARTIDO,
          version: 1,
          golesLocal: 1,
          golesVisitante: 0,
          jugadorDelPartidoPerfilId: PERFIL_DT,
        },
        contextoCon('usuario-organizador'),
      ),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('sin mandar jugadorDelPartidoPerfilId, no se toca esa columna', async () => {
    const consultas = mockearDb({ rolEnOrganizacion: 'owner' });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      { partidoId: PARTIDO, version: 1, golesLocal: 1, golesVisitante: 0 },
      contextoCon('usuario-organizador'),
    );

    const update = consultas.find((c) => c.texto.startsWith('UPDATE partido'));
    expect(update?.texto).not.toContain('jugador_del_partido_perfil_id');
  });

  it('mandar jugadorDelPartidoPerfilId null lo limpia explícitamente', async () => {
    const consultas = mockearDb({
      rolEnOrganizacion: 'owner',
      estadoPartido: 'played',
      golesLocalPrevios: 1,
      golesVisitantePrevios: 0,
      version: 2,
    });
    const { cargarResultado } = await import('./cargarResultado');

    await cargarResultado(
      {
        partidoId: PARTIDO,
        version: 2,
        golesLocal: 1,
        golesVisitante: 0,
        jugadorDelPartidoPerfilId: null,
      },
      contextoCon('usuario-organizador'),
    );

    const update = consultas.find((c) => c.texto.startsWith('UPDATE partido'));
    expect(update?.texto).toContain('jugador_del_partido_perfil_id = $8');
    expect(update?.valores).toEqual([
      PARTIDO,
      1,
      0,
      'confirmed',
      'usuario-organizador',
      null,
      null,
      null,
      2,
    ]);
  });

  it('partido inexistente, NO_ENCONTRADO', async () => {
    vi.doMock('@/db/cliente', () => ({
      obtenerPool: () => ({ query: async () => ({ rows: [] }) }),
    }));
    const { cargarResultado } = await import('./cargarResultado');
    await expect(
      cargarResultado(
        { partidoId: PARTIDO, version: 1, golesLocal: 1, golesVisitante: 0 },
        contextoCon('usuario-1'),
      ),
    ).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
  });
});
