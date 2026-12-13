// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { PanelColaboradores } from './PanelColaboradores';

const refresh = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refresh.mockClear();
});

const COLABORADORA = { usuarioId: 'u-1', nombreVisible: 'Lucía Fernández' };

describe('PanelColaboradores', () => {
  /**
   * Revisión de UX: la fila decía solo el nombre, y qué podía hacer esa
   * persona estaba en un párrafo de 205 caracteres al pie de la lista.
   * El rol es una etiqueta; el alcance —este torneo— ya lo dice el
   * título del acordeón que contiene al panel.
   */
  it('cada fila dice el rol, sin párrafo que lo explique al pie', () => {
    const { getByText, queryByText } = render(
      <PanelColaboradores torneoId="t-1" colaboradores={[COLABORADORA]} />,
    );

    expect(getByText('Lucía Fernández')).toBeTruthy();
    expect(getByText('Colaborador')).toBeTruthy();
    expect(queryByText(/Va a poder cargar resultados/)).toBeNull();
    expect(queryByText(/Es una asignación por torneo/)).toBeNull();
  });

  it('sin colaboradores muestra el estado vacío y el formulario', () => {
    const { getByText, queryByText } = render(
      <PanelColaboradores torneoId="t-1" colaboradores={[]} />,
    );

    expect(getByText(/todavía no tiene colaboradores asignados/)).toBeTruthy();
    expect(getByText('Asignar colaborador')).toBeTruthy();
    expect(queryByText('Colaborador')).toBeNull();
  });
  /**
   * El camino que reemplaza al correo a ciegas. Dos cosas se verifican
   * acá y no en el servicio: que el buscador pegue a la ruta de este
   * torneo, y que al elegir se asigne **por `usuarioId`** — si el
   * navegador devolviera el correo, taparlo en la lista sería
   * decoración.
   */
  it('buscar y elegir asigna por usuarioId, no por correo', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/api/torneos/buscar-personas')) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            data: {
              personas: [
                {
                  usuarioId: 'u-9',
                  nombreCompleto: 'Hugo Benítez',
                  emailEnmascarado: 'hugo•••••@gmail.com',
                },
              ],
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    const { getByLabelText, findByText } = render(
      <PanelColaboradores torneoId="t-1" colaboradores={[]} />,
    );

    fireEvent.change(getByLabelText('Buscá a la persona'), { target: { value: 'benitez' } });

    const opcion = await findByText('Hugo Benítez', {}, { timeout: 2000 });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/torneos/buscar-personas?torneoId=t-1&texto=benitez',
        expect.anything(),
      ),
    );

    fireEvent.click(opcion);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/torneos/invitar-colaborador',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ torneoId: 't-1', usuarioId: 'u-9' }),
        }),
      ),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  /** El correo sigue estando, para quien todavía no tiene cuenta. */
  it('mantiene el camino por correo, con su etiqueta a la vista', () => {
    const { getByLabelText } = render(<PanelColaboradores torneoId="t-1" colaboradores={[]} />);
    expect(getByLabelText('¿No tiene cuenta? Asignala por correo')).toBeTruthy();
  });
});
