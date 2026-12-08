// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { CargaDeResultado, type IntegranteElegible } from './CargaDeResultado';

const refresh = vi.fn();
const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refresh.mockClear();
  push.mockClear();
});

const PARTIDO = {
  id: 'p-1',
  numeroFecha: 1,
  equipoLocalId: 'equipo-local',
  equipoLocalNombre: 'Los Pibes',
  equipoVisitanteId: 'equipo-visitante',
  equipoVisitanteNombre: 'Racing del Barrio',
  version: 1,
};

const JUAN: IntegranteElegible = {
  perfilId: 'perfil-1',
  nombreVisible: 'Juan',
  rolEnTorneo: 'player',
  numeroCamiseta: null,
};

const DT: IntegranteElegible = {
  perfilId: 'perfil-dt',
  nombreVisible: 'DT Pedro',
  rolEnTorneo: 'coach',
  numeroCamiseta: null,
};

function montar(elegiblesLocal: IntegranteElegible[] = []) {
  return render(
    <CargaDeResultado
      torneoId="t-1"
      partido={PARTIDO}
      elegiblesPorEquipo={elegiblesLocal.length > 0 ? { 'equipo-local': elegiblesLocal } : {}}
    />,
  );
}

/** Un toque: el botón con el número, dentro del grupo de ese equipo. */
function elegir(equipo: string, goles: number | 'Más') {
  const grupo = screen.getByRole('group', { name: `Goles de ${equipo}` });
  fireEvent.click(within(grupo).getByRole('button', { name: String(goles) }));
}

function botonGuardar(): HTMLButtonElement {
  return screen.getByRole('button', {
    name: /^Guardar (resultado|\d+ – \d+)$/,
  }) as HTMLButtonElement;
}

function respuestaOk() {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function cuerpoEnviado(fetchMock: ReturnType<typeof vi.fn>) {
  return JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
}

describe('CargaDeResultado: el marcador en tres toques', () => {
  /**
   * Lo que pidió quien lo usa: el árbitro, en medio de la fecha. Los
   * goles del local, los del visitante y guardar; nada más en el medio.
   */
  it('local, visitante y guardar: tres toques mandan el resultado', async () => {
    const fetchMock = respuestaOk();
    montar();

    elegir('Los Pibes', 2);
    elegir('Racing del Barrio', 1);
    fireEvent.click(botonGuardar());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock)).toEqual({
      partidoId: 'p-1',
      version: 1,
      golesLocal: 2,
      golesVisitante: 1,
    });
    // De vuelta a la lista, para elegir el próximo partido.
    await waitFor(() => expect(push).toHaveBeenCalledWith('/torneo/t-1/gestionar/resultados'));
  });

  it('el botón repite lo elegido: es la confirmación, sin un toque más', () => {
    montar();
    elegir('Los Pibes', 3);
    elegir('Racing del Barrio', 0);
    expect(botonGuardar().textContent).toBe('Guardar 3 – 0');
  });

  it('el número elegido queda marcado, no sólo por el color', () => {
    montar();
    elegir('Los Pibes', 4);
    const grupo = screen.getByRole('group', { name: 'Goles de Los Pibes' });
    expect(within(grupo).getByRole('button', { name: '4' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(within(grupo).getByRole('button', { name: '3' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('con un solo equipo elegido, dice qué falta y el botón lo referencia', () => {
    montar();
    elegir('Los Pibes', 2);
    const boton = botonGuardar();
    expect(boton.disabled).toBe(true);
    const motivo = screen.getByText('Faltan los goles de Racing del Barrio.');
    expect(boton.getAttribute('aria-describedby')).toBe(motivo.id);
  });

  it('0 a 0 también se elige: cero es un número, no un campo vacío', async () => {
    const fetchMock = respuestaOk();
    montar();
    elegir('Los Pibes', 0);
    elegir('Racing del Barrio', 0);
    fireEvent.click(botonGuardar());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock)).toMatchObject({ golesLocal: 0, golesVisitante: 0 });
  });

  it('10 o más: "Más" abre un campo para escribirlo', async () => {
    const fetchMock = respuestaOk();
    montar();
    elegir('Los Pibes', 'Más');
    fireEvent.change(screen.getByLabelText('Goles de Los Pibes (10 o más)'), {
      target: { value: '12' },
    });
    elegir('Racing del Barrio', 1);
    fireEvent.click(botonGuardar());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock)).toMatchObject({ golesLocal: 12, golesVisitante: 1 });
  });

  it('si el servidor lo rechaza, lo dice y se queda en la pantalla', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ ok: false, error: { mensaje: 'Otro ya cargó este resultado.' } }),
      }),
    );
    montar();
    elegir('Los Pibes', 1);
    elegir('Racing del Barrio', 1);
    fireEvent.click(botonGuardar());
    await waitFor(() => expect(botonGuardar().disabled).toBe(false));
    expect(push).not.toHaveBeenCalled();
  });
});

const ABRIR_PLANILLA = 'Goleadores, tarjetas y figura (opcional)';

function abrirPlanilla() {
  fireEvent.click(screen.getByText(ABRIR_PLANILLA));
}

/** Qué se anota: gol, amarilla, roja, figura, en contra. */
function anotar(tipo: string) {
  const grupo = screen.getByRole('group', { name: 'Qué anotás' });
  fireEvent.click(within(grupo).getByRole('button', { name: tipo }));
}

/** Un toque sobre la persona, dentro del grupo de su equipo. */
function tocar(equipo: string, persona: string) {
  const grupo = screen.getByRole('group', { name: equipo });
  fireEvent.click(within(grupo).getByRole('button', { name: persona }));
}

describe('CargaDeResultado: lo opcional, cerrado', () => {
  it('sin habilitados en ningún equipo, no ofrece goleadores y explica por qué', () => {
    montar();
    expect(screen.queryByText(ABRIR_PLANILLA)).toBeNull();
    expect(screen.getByText(/tienen que cargar su lista de buena fe/)).toBeTruthy();
  });

  it('la planilla no se ve hasta que se pide', () => {
    montar([JUAN]);
    expect(screen.queryByRole('group', { name: 'Qué anotás' })).toBeNull();
    abrirPlanilla();
    expect(screen.getByRole('group', { name: 'Qué anotás' })).toBeTruthy();
  });
});

/**
 * La planilla a toques: lo que se anota queda elegido —arranca en
 * "Gol"— y cada toque sobre una persona es un evento. Sin
 * desplegables: eran dos por evento, más el botón de agregar.
 */
describe('CargaDeResultado: la planilla a toques', () => {
  it('un toque sobre el jugador es un gol: lo manda en eventos', async () => {
    const fetchMock = respuestaOk();
    montar([JUAN]);
    elegir('Los Pibes', 1);
    elegir('Racing del Barrio', 0);
    abrirPlanilla();
    tocar('Los Pibes', 'Juan');
    fireEvent.click(botonGuardar());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock).eventos).toEqual([
      { perfilId: 'perfil-1', equipoId: 'equipo-local', tipoEvento: 'goal' },
    ]);
  });

  it('dos goles, dos toques; y el tipo elegido se mantiene', async () => {
    const fetchMock = respuestaOk();
    montar([JUAN]);
    elegir('Los Pibes', 2);
    elegir('Racing del Barrio', 0);
    abrirPlanilla();
    tocar('Los Pibes', 'Juan');
    tocar('Los Pibes', 'Juan');
    anotar('Amarilla');
    tocar('Los Pibes', 'Juan');
    fireEvent.click(botonGuardar());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(
      cuerpoEnviado(fetchMock).eventos.map((e: { tipoEvento: string }) => e.tipoEvento),
    ).toEqual(['goal', 'goal', 'yellow_card']);
  });

  it('lo anotado se lista y se puede quitar', () => {
    montar([JUAN]);
    abrirPlanilla();
    tocar('Los Pibes', 'Juan');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar gol: Juan' }));
    expect(screen.queryByRole('button', { name: 'Quitar gol: Juan' })).toBeNull();
  });

  it('el cuerpo técnico aparece sólo al anotar tarjetas', () => {
    montar([JUAN, DT]);
    abrirPlanilla();
    const local = () => screen.getByRole('group', { name: 'Los Pibes' });
    expect(within(local()).queryByRole('button', { name: 'DT Pedro (DT)' })).toBeNull();
    anotar('Roja');
    tocar('Los Pibes', 'DT Pedro (DT)');
    expect(screen.getByRole('button', { name: 'Quitar roja: DT Pedro' })).toBeTruthy();
  });

  it('el gol en contra se anota al jugador de su equipo', async () => {
    const fetchMock = respuestaOk();
    montar([JUAN]);
    elegir('Los Pibes', 0);
    elegir('Racing del Barrio', 1);
    abrirPlanilla();
    anotar('En contra');
    tocar('Los Pibes', 'Juan');
    // Cuenta para el otro equipo: 0–1 cuadra y no hay aviso.
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(botonGuardar());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock).eventos).toEqual([
      { perfilId: 'perfil-1', equipoId: 'equipo-local', tipoEvento: 'own_goal' },
    ]);
  });
});

describe('CargaDeResultado: la figura', () => {
  it('sin elegir figura, no manda el campo', async () => {
    const fetchMock = respuestaOk();
    montar([JUAN]);
    elegir('Los Pibes', 1);
    elegir('Racing del Barrio', 0);
    fireEvent.click(botonGuardar());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock).jugadorDelPartidoPerfilId).toBeUndefined();
  });

  it('"Figura" y un toque: la manda al guardar', async () => {
    const fetchMock = respuestaOk();
    montar([JUAN]);
    elegir('Los Pibes', 1);
    elegir('Racing del Barrio', 0);
    abrirPlanilla();
    anotar('Figura');
    tocar('Los Pibes', 'Juan');
    fireEvent.click(botonGuardar());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock).jugadorDelPartidoPerfilId).toBe('perfil-1');
    // Elegir la figura no suma un evento.
    expect(cuerpoEnviado(fetchMock).eventos).toBeUndefined();
  });

  it('es una sola: tocarla otra vez la saca', () => {
    montar([JUAN]);
    abrirPlanilla();
    anotar('Figura');
    tocar('Los Pibes', 'Juan');
    const juan = within(screen.getByRole('group', { name: 'Los Pibes' })).getByRole('button', {
      name: 'Juan',
    });
    expect(juan.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(juan);
    expect(juan.getAttribute('aria-pressed')).toBe('false');
  });

  it('sin jugadores (sólo DT), no ofrece figura', () => {
    montar([DT]);
    abrirPlanilla();
    const grupo = screen.getByRole('group', { name: 'Qué anotás' });
    expect(within(grupo).queryByRole('button', { name: 'Figura' })).toBeNull();
  });
});

/**
 * UC-33 — Un partido que no se jugó: algo semanal en un torneo amateur
 * (un equipo que no se presenta, una cancha inundada). También en tres
 * toques: "No se jugó", qué pasó y guardar.
 */
describe('CargaDeResultado: partido no disputado', () => {
  function quePaso(opcion: string) {
    const grupo = screen.getByRole('group', { name: 'Qué pasó' });
    fireEvent.click(within(grupo).getByRole('button', { name: opcion }));
  }

  it('no muestra las opciones hasta que se pide: lo habitual es que se haya jugado', () => {
    montar();
    expect(screen.getByText('No se jugó')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Qué pasó' })).toBeNull();
  });

  it('suspendido en tres toques, con motivo opcional', async () => {
    const fetchMock = respuestaOk();
    montar();
    fireEvent.click(screen.getByText('No se jugó'));
    quePaso('Se suspendió');
    fireEvent.change(screen.getByLabelText('Motivo (opcional)'), {
      target: { value: 'Se inundó la cancha' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, opciones] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/partidos/no-disputado');
    expect(JSON.parse(opciones.body)).toEqual({
      partidoId: 'p-1',
      resolucion: 'postponed',
      motivo: 'Se inundó la cancha',
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith('/torneo/t-1/gestionar/resultados'));
  });

  it('sin elegir qué pasó no deja guardar, y dice por qué', () => {
    montar();
    fireEvent.click(screen.getByText('No se jugó'));
    const guardar = screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement;
    expect(guardar.disabled).toBe(true);
    expect(screen.getByText('Elegí qué pasó con el partido.')).toBeTruthy();
  });

  /** La presentación ya trae el ganador: un toque, no dos. */
  it('ganado por presentación: la opción nombra al equipo ganador', async () => {
    const fetchMock = respuestaOk();
    montar();
    fireEvent.click(screen.getByText('No se jugó'));
    quePaso('Ganó Racing del Barrio por presentación');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      partidoId: 'p-1',
      resolucion: 'walkover',
      equipoGanadorId: 'equipo-visitante',
    });
  });

  it('cambiar de opción no deja colgado el ganador de antes', async () => {
    const fetchMock = respuestaOk();
    montar();
    fireEvent.click(screen.getByText('No se jugó'));
    quePaso('Ganó Los Pibes por presentación');
    quePaso('Se anuló');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    // El servicio rechaza `equipoGanadorId` para todo lo que no sea walkover.
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      partidoId: 'p-1',
      resolucion: 'cancelled',
    });
  });

  it('cancelar cierra sin mandar nada', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    montar();
    fireEvent.click(screen.getByText('No se jugó'));
    fireEvent.click(screen.getByText('Cancelar'));
    expect(screen.queryByRole('group', { name: 'Qué pasó' })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

/**
 * UC-34: avisar **sin bloquear**. Cargar la planilla es opcional, y un
 * formulario que se traba hasta que cuadre empuja a no cargar ningún
 * goleador.
 */
describe('CargaDeResultado: la suma de goles (UC-34)', () => {
  function montarConUnGolDeTres() {
    montar([JUAN]);
    elegir('Los Pibes', 3);
    elegir('Racing del Barrio', 0);
    abrirPlanilla();
    tocar('Los Pibes', 'Juan');
  }

  it('avisa, nombrando el equipo y las dos cuentas', () => {
    montarConUnGolDeTres();
    expect(screen.getByRole('status').textContent).toContain(
      'Los Pibes: 3 en el marcador y 1 atribuido',
    );
  });

  it('no bloquea: el botón de guardar sigue habilitado y manda igual', async () => {
    const fetchMock = respuestaOk();
    montarConUnGolDeTres();
    expect(botonGuardar().disabled).toBe(false);
    fireEvent.click(botonGuardar());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock).golesLocal).toBe(3);
    expect(cuerpoEnviado(fetchMock).eventos).toHaveLength(1);
  });

  it('al completar la planilla el aviso se va', () => {
    montarConUnGolDeTres();
    tocar('Los Pibes', 'Juan');
    tocar('Los Pibes', 'Juan');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('sin cargar ningún gol no avisa nada: la planilla es opcional', () => {
    montar([JUAN]);
    elegir('Los Pibes', 3);
    elegir('Racing del Barrio', 0);
    expect(screen.queryByRole('status')).toBeNull();
  });
});

/**
 * El árbitro anota "el 7", no "Martínez". Quien carga el resultado
 * viene leyendo esa planilla, así que cada botón lleva el número.
 */
describe('CargaDeResultado con números de camiseta', () => {
  function conElegible(numeroCamiseta: number | null, nombreVisible: string) {
    montar([{ perfilId: 'p-1', nombreVisible, rolEnTorneo: 'player', numeroCamiseta }]);
    abrirPlanilla();
  }

  it('nombra a cada persona con su número adelante', () => {
    conElegible(7, 'Lucía Martínez');
    expect(screen.getByRole('button', { name: '7 · Lucía Martínez' })).toBeTruthy();
  });

  /** Sin número cargado, el nombre solo: no inventa un "null ·". */
  it('sin número, muestra sólo el nombre', () => {
    conElegible(null, 'Ana Quiroga');
    expect(screen.getByRole('button', { name: 'Ana Quiroga' })).toBeTruthy();
  });
});
