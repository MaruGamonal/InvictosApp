// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { FilaIntegranteGestion } from './FilaIntegranteGestion';

const push = vi.fn();
const refresh = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
}));

afterEach(() => {
  cleanup();
  push.mockClear();
  refresh.mockClear();
  vi.unstubAllGlobals();
});

describe('FilaIntegranteGestion', () => {
  /**
   * La × de la fila propia decía "Dejar el equipo" sólo en el `title`:
   * la acción más definitiva de la pantalla, escondida detrás de un
   * símbolo, y la única que un jugador tenía acá. Ahora irse es el botón
   * con su texto al pie (`PanelDejarEquipo`) y la fila propia no tiene ×.
   */
  it('sobre la fila propia no hay × (irse es el botón al pie)', () => {
    const { queryByTitle, queryByText } = render(
      <FilaIntegranteGestion
        equipoId="eq-1"
        perfilId="perfil-1"
        nombreVisible="Ana"
        fotoUrl={null}
        rolesEquipo={['player']}
        esUnoMismo
        esCapitanViewer={false}
        puedeQuitarIntegrantes={false}
      />,
    );
    expect(queryByTitle('Dejar el equipo')).toBeNull();
    expect(queryByTitle('Quitar a Ana del plantel')).toBeNull();
    expect(queryByText('Quitar del plantel')).toBeNull();
  });

  /**
   * El plantel entero gestiona el equipo, pero sacar gente quedó en
   * capitán y delegado, y designar roles sigue siendo del capitán: el
   * delegado ve la × y no "Más opciones".
   */
  it('el delegado puede quitar a otro integrante, pero no designar roles', () => {
    const { getByTitle, queryByText } = render(
      <FilaIntegranteGestion
        equipoId="eq-1"
        perfilId="perfil-2"
        nombreVisible="Bruno"
        fotoUrl={null}
        rolesEquipo={['player']}
        esUnoMismo={false}
        esCapitanViewer={false}
        puedeQuitarIntegrantes
      />,
    );
    expect(getByTitle('Quitar a Bruno del plantel')).toBeTruthy();
    expect(queryByText('Más opciones')).toBeNull();
  });

  it('sobre uno mismo siendo capitán, no muestra × (no puede irse sin reemplazo)', () => {
    const { queryByTitle } = render(
      <FilaIntegranteGestion
        equipoId="eq-1"
        perfilId="perfil-1"
        nombreVisible="Ana"
        fotoUrl={null}
        rolesEquipo={['captain']}
        esUnoMismo
        esCapitanViewer
        puedeQuitarIntegrantes
      />,
    );
    expect(queryByTitle('Dejar el equipo')).toBeNull();
  });

  it('un jugador, sobre otro integrante, no muestra acciones de gestión', () => {
    const { queryByText, queryByTitle } = render(
      <FilaIntegranteGestion
        equipoId="eq-1"
        perfilId="perfil-2"
        nombreVisible="Bruno"
        fotoUrl={null}
        rolesEquipo={['player']}
        esUnoMismo={false}
        esCapitanViewer={false}
        puedeQuitarIntegrantes={false}
      />,
    );
    expect(queryByTitle('Quitar a Bruno del plantel')).toBeNull();
    expect(queryByText('Más opciones')).toBeNull();
  });

  it('el capitán ve la × rápida y, en "Más opciones", los roles designables', () => {
    const { getByText, getByTitle, queryByText } = render(
      <FilaIntegranteGestion
        equipoId="eq-1"
        perfilId="perfil-2"
        nombreVisible="Bruno"
        fotoUrl={null}
        rolesEquipo={['player', 'delegate']}
        esUnoMismo={false}
        esCapitanViewer
        puedeQuitarIntegrantes
      />,
    );
    expect(getByTitle('Quitar a Bruno del plantel')).toBeTruthy();
    expect(queryByText('Pasar la capitanía')).toBeNull();

    fireEvent.click(getByText('Más opciones'));
    expect(getByText('Pasar la capitanía')).toBeTruthy();
    expect(getByText('Hacer DT')).toBeTruthy();
    expect(getByText('Quitar como delegado')).toBeTruthy();
    expect(queryByText('Quitar del plantel')).toBeNull();
  });

  it('en "Más opciones", "Pasar a delegado/a" llama a cambiar-rol con accion asignar', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal('fetch', fetchMock);

    const { getByText } = render(
      <FilaIntegranteGestion
        equipoId="eq-1"
        perfilId="perfil-2"
        nombreVisible="Bruno"
        fotoUrl={null}
        rolesEquipo={['player']}
        esUnoMismo={false}
        esCapitanViewer
        puedeQuitarIntegrantes
      />,
    );
    fireEvent.click(getByText('Más opciones'));
    fireEvent.click(getByText('Pasar a delegado/a'));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/equipos/cambiar-rol',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            equipoId: 'eq-1',
            perfilId: 'perfil-2',
            rol: 'delegate',
            accion: 'asignar',
          }),
        }),
      ),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('en "Más opciones", "Quitar como delegado" llama a cambiar-rol con accion quitar', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal('fetch', fetchMock);

    const { getByText } = render(
      <FilaIntegranteGestion
        equipoId="eq-1"
        perfilId="perfil-2"
        nombreVisible="Bruno"
        fotoUrl={null}
        rolesEquipo={['player', 'delegate']}
        esUnoMismo={false}
        esCapitanViewer
        puedeQuitarIntegrantes
      />,
    );
    fireEvent.click(getByText('Más opciones'));
    fireEvent.click(getByText('Quitar como delegado'));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/equipos/cambiar-rol',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            equipoId: 'eq-1',
            perfilId: 'perfil-2',
            rol: 'delegate',
            accion: 'quitar',
          }),
        }),
      ),
    );
  });

  it('la × sobre otro integrante pide confirmación antes de llamar a la API', async () => {
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(false));
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { getByTitle } = render(
      <FilaIntegranteGestion
        equipoId="eq-1"
        perfilId="perfil-2"
        nombreVisible="Bruno"
        fotoUrl={null}
        rolesEquipo={['player']}
        esUnoMismo={false}
        esCapitanViewer
        puedeQuitarIntegrantes
      />,
    );
    fireEvent.click(getByTitle('Quitar a Bruno del plantel'));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('"Pasar la capitanía" pide confirmación (transferencia) antes de llamar a la API', async () => {
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true));
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal('fetch', fetchMock);

    const { getByText } = render(
      <FilaIntegranteGestion
        equipoId="eq-1"
        perfilId="perfil-2"
        nombreVisible="Bruno"
        fotoUrl={null}
        rolesEquipo={['player']}
        esUnoMismo={false}
        esCapitanViewer
        puedeQuitarIntegrantes
      />,
    );
    fireEvent.click(getByText('Más opciones'));
    fireEvent.click(getByText('Pasar la capitanía'));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/equipos/cambiar-rol',
        expect.objectContaining({
          body: JSON.stringify({
            equipoId: 'eq-1',
            perfilId: 'perfil-2',
            rol: 'captain',
            accion: 'asignar',
          }),
        }),
      ),
    );
  });

  /**
   * El capitán que juega: al crear el equipo podía no haber quedado como
   * jugador, y no tenía forma de sumarse. Sin ese rol entraba a la lista
   * de buena fe "sin cupo" — sin goles, tarjetas ni jugador del partido.
   */
  it('el capitán, sobre sí mismo, puede sumarse como jugador', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal('fetch', fetchMock);
    const { getByText } = render(
      <FilaIntegranteGestion
        equipoId="equipo-1"
        perfilId="perfil-yo"
        nombreVisible="Ana"
        fotoUrl={null}
        rolesEquipo={['captain']}
        esUnoMismo
        esCapitanViewer
        puedeQuitarIntegrantes
      />,
    );
    fireEvent.click(getByText('Sumarme como jugador/a'));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/equipos/cambiar-rol',
        expect.objectContaining({
          body: JSON.stringify({
            equipoId: 'equipo-1',
            perfilId: 'perfil-yo',
            rol: 'player',
            accion: 'asignar',
          }),
        }),
      ),
    );
  });
});
