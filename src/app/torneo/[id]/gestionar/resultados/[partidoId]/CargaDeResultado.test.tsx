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

describe('CargaDeResultado: lo opcional, cerrado', () => {
  it('sin habilitados en ningún equipo, no ofrece goleadores y explica por qué', () => {
    montar();
    expect(screen.queryByText('Goleadores, tarjetas y figura (opcional)')).toBeNull();
    expect(screen.getByText(/tienen que cargar su lista de buena fe/)).toBeTruthy();
  });

  it('goleadores y figura no se ven hasta que se piden', () => {
    montar([JUAN]);
    expect(screen.queryByLabelText('Jugador del partido')).toBeNull();
    fireEvent.click(screen.getByText('Goleadores, tarjetas y figura (opcional)'));
    expect(screen.getByLabelText('Jugador del partido')).toBeTruthy();
  });

  it('atribuye un gol a un jugador habilitado: lo manda en eventos', async () => {
    const fetchMock = respuestaOk();
    montar([JUAN]);

    elegir('Los Pibes', 1);
    elegir('Racing del Barrio', 0);
    fireEvent.click(screen.getByText('Goleadores, tarjetas y figura (opcional)'));
    // Por default ya queda seleccionado el primer habilitado con tipo "Gol".
    fireEvent.click(screen.getByText('+ Agregar gol o tarjeta'));
    fireEvent.click(botonGuardar());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock).eventos).toEqual([
      { perfilId: 'perfil-1', equipoId: 'equipo-local', tipoEvento: 'goal' },
    ]);
  });

  it('sin jugadores elegibles (sólo DT), no ofrece elegir jugador del partido', () => {
    montar([DT]);
    fireEvent.click(screen.getByText('Goleadores, tarjetas y figura (opcional)'));
    expect(screen.queryByLabelText('Jugador del partido')).toBeNull();
  });

  it('sin elegir figura, no manda el campo', async () => {
    const fetchMock = respuestaOk();
    montar([JUAN]);
    elegir('Los Pibes', 1);
    elegir('Racing del Barrio', 0);
    fireEvent.click(botonGuardar());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock).jugadorDelPartidoPerfilId).toBeUndefined();
  });

  it('elige un jugador del partido y lo manda al guardar', async () => {
    const fetchMock = respuestaOk();
    montar([JUAN]);
    elegir('Los Pibes', 1);
    elegir('Racing del Barrio', 0);
    fireEvent.click(screen.getByText('Goleadores, tarjetas y figura (opcional)'));
    fireEvent.change(screen.getByLabelText('Jugador del partido'), {
      target: { value: 'perfil-1' },
    });
    fireEvent.click(botonGuardar());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock).jugadorDelPartidoPerfilId).toBe('perfil-1');
  });

  it('a un integrante del cuerpo técnico solo se le puede acreditar amarilla o roja, no gol', () => {
    montar([DT]);
    fireEvent.click(screen.getByText('Goleadores, tarjetas y figura (opcional)'));
    fireEvent.click(screen.getByText('+ Agregar gol o tarjeta'));
    const selectTipo = screen.getByLabelText('Tipo de evento') as HTMLSelectElement;
    expect(Array.from(selectTipo.options).map((o) => o.value)).toEqual(['yellow_card', 'red_card']);
  });
});

/**
 * UC-33 — Un partido que no se jugó: algo semanal en un torneo amateur
 * (un equipo que no se presenta, una cancha inundada).
 */
describe('CargaDeResultado: partido no disputado', () => {
  it('no muestra el formulario hasta que se pide: lo habitual es que se haya jugado', () => {
    montar();
    expect(screen.getByText('No se jugó')).toBeTruthy();
    expect(screen.queryByLabelText('Motivo')).toBeNull();
  });

  it('suspende un partido: manda la resolución y el motivo', async () => {
    const fetchMock = respuestaOk();
    montar();
    fireEvent.click(screen.getByText('No se jugó'));
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Se inundó la cancha' } });
    fireEvent.click(screen.getByText('Guardar'));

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

  /** Una presentación necesita saber quién ganó; una suspensión, no. */
  it('ganado por presentación: pide el equipo y no deja guardar sin elegirlo', async () => {
    const fetchMock = respuestaOk();
    montar();
    fireEvent.click(screen.getByText('No se jugó'));
    fireEvent.change(screen.getByLabelText('Qué pasó con Los Pibes vs Racing del Barrio'), {
      target: { value: 'walkover' },
    });

    const guardar = screen.getByText('Guardar') as HTMLButtonElement;
    expect(guardar.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Equipo ganador por presentación'), {
      target: { value: 'equipo-visitante' },
    });
    expect(guardar.disabled).toBe(false);

    fireEvent.click(guardar);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      partidoId: 'p-1',
      resolucion: 'walkover',
      equipoGanadorId: 'equipo-visitante',
    });
  });

  it('cambiar de resolución limpia el ganador elegido antes', async () => {
    const fetchMock = respuestaOk();
    montar();
    fireEvent.click(screen.getByText('No se jugó'));
    const queMePaso = screen.getByLabelText('Qué pasó con Los Pibes vs Racing del Barrio');
    fireEvent.change(queMePaso, { target: { value: 'walkover' } });
    fireEvent.change(screen.getByLabelText('Equipo ganador por presentación'), {
      target: { value: 'equipo-local' },
    });
    fireEvent.change(queMePaso, { target: { value: 'cancelled' } });

    fireEvent.click(screen.getByText('Guardar'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    // Sin `equipoGanadorId` colgado de la elección anterior: el
    // servicio lo rechaza para todo lo que no sea walkover.
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      partidoId: 'p-1',
      resolucion: 'cancelled',
    });
  });

  it('cancelar cierra el formulario sin mandar nada', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    montar();
    fireEvent.click(screen.getByText('No se jugó'));
    fireEvent.click(screen.getByText('Cancelar'));
    expect(screen.queryByLabelText('Motivo')).toBeNull();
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
    fireEvent.click(screen.getByText('Goleadores, tarjetas y figura (opcional)'));
    fireEvent.click(screen.getByText('+ Agregar gol o tarjeta'));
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
    fireEvent.click(screen.getByText('+ Agregar gol o tarjeta'));
    fireEvent.click(screen.getByText('+ Agregar gol o tarjeta'));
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
 * viene leyendo esa planilla, así que la lista tiene que ofrecer el
 * número.
 */
describe('CargaDeResultado con números de camiseta', () => {
  function conElegible(numeroCamiseta: number | null, nombreVisible: string) {
    montar([{ perfilId: 'p-1', nombreVisible, rolEnTorneo: 'player', numeroCamiseta }]);
    fireEvent.click(screen.getByText('Goleadores, tarjetas y figura (opcional)'));
  }

  it('nombra a cada persona con su número adelante', () => {
    conElegible(7, 'Lucía Martínez');
    expect(screen.getAllByText('7 · Lucía Martínez').length).toBeGreaterThan(0);
  });

  /** Sin número cargado, el nombre solo: no inventa un "null ·". */
  it('sin número, muestra sólo el nombre', () => {
    conElegible(null, 'Ana Quiroga');
    expect(screen.getAllByText('Ana Quiroga').length).toBeGreaterThan(0);
  });
});
