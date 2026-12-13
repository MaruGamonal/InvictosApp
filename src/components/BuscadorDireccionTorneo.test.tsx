// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { BuscadorDireccionTorneo } from './BuscadorDireccionTorneo';

/**
 * Leaflet no se puede dibujar en happy-dom —no hay layout ni tiles—, y
 * tampoco es lo que hay que probar acá: lo que importa es qué hace este
 * componente cuando el mapa avisa dónde se marcó. El doble es un botón
 * que avisa un punto fijo.
 */
vi.mock('./MapaParaMarcar', () => ({
  MapaParaMarcar: ({ onMarcar }: { onMarcar: (p: unknown) => void }) => (
    <button type="button" onClick={() => onMarcar({ latitud: -32.95, longitud: -60.64 })}>
      marcar acá
    </button>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderConLabel(onChange = vi.fn(), ciudad?: string) {
  const utils = render(
    <>
      <label htmlFor="direccion">Dirección</label>
      <BuscadorDireccionTorneo id="direccion" value="" onChange={onChange} ciudad={ciudad} />
    </>,
  );
  return { ...utils, onChange };
}

/** Lo que ahora contesta la ruta: resultados y por qué. */
function responder(cuerpo: { resultados?: unknown[]; motivo?: string }) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, data: { resultados: [], ...cuerpo } }),
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('BuscadorDireccionTorneo', () => {
  it('escribir sin elegir una sugerencia funciona como texto libre, sin coordenadas', () => {
    const { getByLabelText, onChange } = renderConLabel();
    const input = getByLabelText('Dirección') as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'Cancha 3' } });

    expect(onChange).toHaveBeenCalledWith({
      direccion: 'Cancha 3',
      latitud: null,
      longitud: null,
    });
  });

  it('con menos de 3 caracteres, no busca', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { getByLabelText } = renderConLabel();

    fireEvent.change(getByLabelText('Dirección'), { target: { value: 'Ca' } });
    fireEvent.focus(getByLabelText('Dirección'));

    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('con 3+ caracteres, busca (con debounce) y lista las sugerencias', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        data: {
          resultados: [
            {
              direccion: 'Cancha 3, Parque Sarmiento, Rosario, Argentina',
              latitud: -32.9468,
              longitud: -60.6393,
            },
          ],
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByLabelText, getByText, getByRole } = renderConLabel();
    fireEvent.change(getByLabelText('Dirección'), { target: { value: 'Parque Sarmiento' } });

    await waitFor(() =>
      expect(getByText('Cancha 3, Parque Sarmiento, Rosario, Argentina')).toBeTruthy(),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/geocodificacion/buscar?q=Parque'),
    );
    expect(getByRole('listbox')).toBeTruthy();
  });

  it('elegir una sugerencia llama a onChange con direccion+coordenadas y cierra el panel', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        data: {
          resultados: [
            {
              direccion: 'Cancha 3, Parque Sarmiento, Rosario, Argentina',
              latitud: -32.9468,
              longitud: -60.6393,
            },
          ],
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByLabelText, getByText, queryByRole, onChange } = renderConLabel();
    fireEvent.change(getByLabelText('Dirección'), { target: { value: 'Parque Sarmiento' } });
    await waitFor(() =>
      expect(getByText('Cancha 3, Parque Sarmiento, Rosario, Argentina')).toBeTruthy(),
    );
    onChange.mockClear();

    fireEvent.click(getByText('Cancha 3, Parque Sarmiento, Rosario, Argentina'));

    expect(onChange).toHaveBeenCalledWith({
      direccion: 'Cancha 3, Parque Sarmiento, Rosario, Argentina',
      latitud: -32.9468,
      longitud: -60.6393,
    });
    expect(queryByRole('listbox')).toBeNull();
  });

  /**
   * Las tres razones por las que no hay sugerencias decían lo mismo:
   * "no encontramos ninguna dirección con ese texto". Era mentira en
   * dos de las tres, y la razón por la que "nunca encuentra" no se
   * podía distinguir de "esa dirección no existe".
   */
  it('si la búsqueda falla, lo dice como falla y no como "no existe"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    const { getByLabelText, getByText } = renderConLabel();

    fireEvent.change(getByLabelText('Dirección'), { target: { value: 'Parque Sarmiento' } });

    await waitFor(() => expect(getByText(/no responde/)).toBeTruthy());
  });

  it('sin resultados de verdad, invita a escribirla igual', async () => {
    responder({ motivo: 'sin_resultados' });
    const { getByLabelText, getByText } = renderConLabel();

    fireEvent.change(getByLabelText('Dirección'), { target: { value: 'Parque Sarmiento' } });

    await waitFor(() => expect(getByText(/No encontramos esa dirección/)).toBeTruthy());
  });

  /** La ciudad del formulario viaja con la consulta: es lo que desambigua. */
  it('manda la ciudad elegida junto con el texto', async () => {
    const fetchMock = responder({ motivo: 'sin_resultados' });
    const { getByLabelText } = renderConLabel(vi.fn(), 'Rosario, Santa Fe');

    fireEvent.change(getByLabelText('Dirección'), { target: { value: 'Pellegrini 1500' } });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const url = String(fetchMock.mock.calls[0]![0]);
    expect(new URLSearchParams(url.split('?')[1]).get('ciudad')).toBe('Rosario, Santa Fe');
  });

  /**
   * El límite es de toda la aplicación, así que "ocupado" pasa seguido
   * y es pasajero: antes llegaba como lista vacía y la pantalla lo
   * llamaba "no existe". Ahora avisa y vuelve a probar sola.
   */
  /**
   * El límite es de toda la aplicación, así que "ocupado" pasa seguido
   * y es pasajero: antes llegaba como lista vacía y la pantalla lo
   * llamaba "no existe". Ahora avisa y vuelve a probar sola.
   *
   * Con temporizadores reales a propósito: con los falsos, la respuesta
   * del fetch resuelve fuera de `act` y el DOM queda una vuelta atrás —
   * el test fallaba por eso y no por el componente.
   */
  it('si está ocupado, lo dice y reintenta una vez', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, data: { resultados: [], motivo: 'ocupado' } }),
      })
      .mockResolvedValue({
        ok: true,
        json: async () => ({
          ok: true,
          data: {
            resultados: [
              { direccion: 'Pellegrini 1500, Rosario', latitud: -32.9, longitud: -60.6 },
            ],
            motivo: 'ok',
          },
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const { getByLabelText, getByText } = renderConLabel();
    fireEvent.change(getByLabelText('Dirección'), { target: { value: 'Pellegrini 1500' } });

    await waitFor(() => expect(getByText(/ocupado/)).toBeTruthy());
    await waitFor(() => expect(getByText('Pellegrini 1500, Rosario')).toBeTruthy(), {
      timeout: 4000,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  /**
   * La salida para las canchas que OpenStreetMap no tiene cargadas:
   * "cancha de futbol 5 Rosario" devuelve cero y va a seguir
   * devolviendo cero. El organizador sí sabe dónde queda.
   */
  it('ofrece marcar en el mapa, y el mapa aparece recién al pedirlo', async () => {
    responder({ motivo: 'sin_resultados' });
    const { getByRole, queryByText } = renderConLabel();

    expect(queryByText('marcar acá')).toBeNull();
    fireEvent.click(getByRole('button', { name: /Marcala en el mapa/ }));

    await waitFor(() => expect(queryByText('marcar acá')).toBeTruthy());
  });

  it('marcar en el mapa guarda las coordenadas', async () => {
    responder({ motivo: 'sin_resultados' });
    const onChange = vi.fn();
    const { getByRole, findByText } = renderConLabel(onChange);

    fireEvent.click(getByRole('button', { name: /Marcala en el mapa/ }));
    fireEvent.click(await findByText('marcar acá'));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ latitud: -32.95, longitud: -60.64 }),
    );
  });

  /**
   * Sin texto, el torneo quedaría publicado con un punto y nada que
   * leer: se pide la calle más cercana. Con texto no se pisa — lo que
   * escribió esa persona sabe más que la calle de al lado.
   */
  it('sin dirección escrita, completa la más cercana al pin', async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        String(url).includes('/inversa')
          ? { ok: true, data: { direccion: 'Pellegrini 1500, Rosario' } }
          : { ok: true, data: { resultados: [], motivo: 'sin_resultados' } },
    }));
    vi.stubGlobal('fetch', fetchMock);

    const { getByRole, getByLabelText, findByText } = renderConLabel();
    fireEvent.click(getByRole('button', { name: /Marcala en el mapa/ }));
    fireEvent.click(await findByText('marcar acá'));

    await waitFor(() =>
      expect((getByLabelText('Dirección') as HTMLInputElement).value).toBe(
        'Pellegrini 1500, Rosario',
      ),
    );
  });

  it('con dirección escrita, el pin no la pisa', async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        String(url).includes('/inversa')
          ? { ok: true, data: { direccion: 'Otra calle cualquiera' } }
          : { ok: true, data: { resultados: [], motivo: 'sin_resultados' } },
    }));
    vi.stubGlobal('fetch', fetchMock);

    const { getByRole, getByLabelText, findByText } = renderConLabel();
    fireEvent.change(getByLabelText('Dirección'), { target: { value: 'Cancha del club' } });
    fireEvent.click(getByRole('button', { name: /Marcala en el mapa/ }));
    fireEvent.click(await findByText('marcar acá'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect((getByLabelText('Dirección') as HTMLInputElement).value).toBe('Cancha del club');
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/inversa'))).toBe(false);
  });
});
