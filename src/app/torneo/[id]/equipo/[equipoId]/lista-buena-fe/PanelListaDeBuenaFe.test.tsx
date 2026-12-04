// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { PanelListaDeBuenaFe } from './PanelListaDeBuenaFe';
import type { IntegranteListaDeBuenaFe } from '@/services/inscripciones/obtenerListaDeBuenaFe';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const INTEGRANTES: IntegranteListaDeBuenaFe[] = [
  {
    perfilId: 'p-1',
    nombreVisible: 'Bruno Sosa',
    rolesEquipo: ['captain', 'player'],
    rolHabilitado: null,
    numeroCamiseta: null,
    yaHabilitadoEnOtroEquipo: false,
  },
  {
    perfilId: 'p-2',
    nombreVisible: 'Leo Ferrari',
    rolesEquipo: ['player'],
    rolHabilitado: null,
    numeroCamiseta: null,
    yaHabilitadoEnOtroEquipo: true,
  },
];

describe('PanelListaDeBuenaFe', () => {
  it('marca disabled y con aviso a quien ya está habilitado en otro equipo, y cuenta solo a los jugadores elegibles', () => {
    const { getByText } = render(
      <PanelListaDeBuenaFe
        torneoId="t-1"
        equipoId="eq-1"
        integrantes={INTEGRANTES}
        minJugadores={7}
        maxJugadores={15}
        cerrada={false}
      />,
    );
    expect(getByText('Ya está en otro equipo de este torneo')).toBeTruthy();
    expect(getByText('1 jugador')).toBeTruthy();
    expect(getByText('máx. 15 jugadores')).toBeTruthy();
  });

  it('cuenta aparte a quien va sin cupo: el capitán sin rol de jugador no es "0 habilitados"', () => {
    // Pasó: con el capitán tildado decía "0 habilitados", porque sólo
    // contaba jugadores, y se leía como que la lista estaba vacía.
    const { getByText } = render(
      <PanelListaDeBuenaFe
        torneoId="t-1"
        equipoId="eq-1"
        integrantes={[
          { ...INTEGRANTES[0]!, rolesEquipo: ['captain'] },
          { ...INTEGRANTES[1]!, yaHabilitadoEnOtroEquipo: false },
        ]}
        minJugadores={null}
        maxJugadores={null}
        cerrada={false}
      />,
    );
    expect(getByText('1 jugador · 1 más sin cupo (DT o delegado)')).toBeTruthy();
  });

  it('al confirmar, envía solo a los seleccionados con el rol inferido', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        data: { advertenciaMinimoNoAlcanzado: false, pendientes: [] },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByText } = render(
      <PanelListaDeBuenaFe
        torneoId="t-1"
        equipoId="eq-1"
        integrantes={INTEGRANTES}
        minJugadores={7}
        maxJugadores={15}
        cerrada={false}
      />,
    );
    fireEvent.click(getByText('Confirmar lista'));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/inscripciones/confirmar-plantel',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            torneoId: 't-1',
            equipoId: 'eq-1',
            integrantes: [{ perfilId: 'p-1', rolEnTorneo: 'player' }],
          }),
        }),
      ),
    );
    await waitFor(() => expect(getByText('Lista confirmada.')).toBeTruthy());
  });

  it('con el torneo cerrado a incorporaciones, no muestra el formulario', () => {
    const { getByText, queryByText } = render(
      <PanelListaDeBuenaFe
        torneoId="t-1"
        equipoId="eq-1"
        integrantes={INTEGRANTES}
        minJugadores={7}
        maxJugadores={15}
        cerrada
      />,
    );
    expect(
      getByText('Este torneo ya cerró las incorporaciones a la lista de buena fe.'),
    ).toBeTruthy();
    expect(queryByText('Confirmar lista')).toBeNull();
  });

  it('si la API falla, muestra el error', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, error: { mensaje: 'No se pudo.' } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByText } = render(
      <PanelListaDeBuenaFe
        torneoId="t-1"
        equipoId="eq-1"
        integrantes={INTEGRANTES}
        minJugadores={7}
        maxJugadores={15}
        cerrada={false}
      />,
    );
    fireEvent.click(getByText('Confirmar lista'));
    await waitFor(() => expect(getByText('No se pudo.')).toBeTruthy());
  });
});

/**
 * El número existía en el esquema desde el principio,
 * `confirmarPlantel` lo aceptaba y dos pantallas lo mostraban — pero
 * ninguna lo pedía, así que era siempre nulo. Es el dato con el que
 * trabaja el árbitro.
 */
/**
 * El número existía en el esquema desde el principio,
 * `confirmarPlantel` lo aceptaba y dos pantallas lo mostraban — pero
 * ninguna lo pedía, así que era siempre nulo. Es el dato con el que
 * trabaja el árbitro: anota "el 7", no el apellido.
 */
describe('PanelListaDeBuenaFe y el número de camiseta', () => {
  function montar() {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        data: { advertenciaMinimoNoAlcanzado: false, pendientes: [] },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const utilidades = render(
      <PanelListaDeBuenaFe
        torneoId="t-1"
        equipoId="eq-1"
        integrantes={INTEGRANTES}
        minJugadores={7}
        maxJugadores={15}
        cerrada={false}
      />,
    );
    return { ...utilidades, fetchMock };
  }

  const cuerpoEnviado = (fetchMock: ReturnType<typeof vi.fn>) =>
    JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);

  it('manda el número cargado junto con cada integrante', async () => {
    const { getByLabelText, getByText, fetchMock } = montar();

    fireEvent.change(getByLabelText('Número de camiseta de Bruno Sosa'), {
      target: { value: '7' },
    });
    fireEvent.click(getByText('Confirmar lista'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock).integrantes).toContainEqual(
      expect.objectContaining({ perfilId: 'p-1', numeroCamiseta: 7 }),
    );
  });

  /**
   * Un campo vacío no es un número: mandar `0` o `NaN` haría que el
   * servidor rechace la lista entera por algo que nadie escribió.
   */
  it('sin número, no manda el campo', async () => {
    const { getByText, fetchMock } = montar();
    fireEvent.click(getByText('Confirmar lista'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(cuerpoEnviado(fetchMock).integrantes[0]).not.toHaveProperty('numeroCamiseta');
  });
});
