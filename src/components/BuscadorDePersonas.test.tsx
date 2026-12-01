// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { BuscadorDePersonas, type PersonaBuscada } from './BuscadorDePersonas';

function montar(
  buscar: (texto: string, signal: AbortSignal) => Promise<PersonaBuscada[]>,
  alElegir = vi.fn(),
) {
  const utilidades = render(
    <BuscadorDePersonas
      id="buscar"
      buscar={buscar}
      alElegir={alElegir}
      mensajeSinResultados="No hay nadie — invitala por correo."
    />,
  );
  return { ...utilidades, alElegir };
}

beforeEach(() => {
  // `shouldAdvanceTime` o `waitFor` se cuelga: esperaría con
  // temporizadores reales mientras el componente usa los falsos.
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('BuscadorDePersonas', () => {
  /** Con dos letras se recorre el padrón entero: ni siquiera pregunta. */
  it('no busca con menos de tres letras', async () => {
    const buscar = vi.fn(async () => []);
    const { getByRole } = montar(buscar);

    fireEvent.change(getByRole('searchbox'), { target: { value: 'ma' } });
    await vi.advanceTimersByTimeAsync(500);

    expect(buscar).not.toHaveBeenCalled();
  });

  it('muestra nombre y detalle, y devuelve la persona elegida', async () => {
    const persona = { id: 'u-9', nombre: 'Lucía Martínez', detalle: 'lu08•••••@gmail.com' };
    const { getByRole, getByText, alElegir } = montar(async () => [persona]);

    fireEvent.change(getByRole('searchbox'), { target: { value: 'martinez' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => expect(getByText('Lucía Martínez')).toBeTruthy());
    expect(getByText('lu08•••••@gmail.com')).toBeTruthy();

    fireEvent.click(getByText('Lucía Martínez'));
    expect(alElegir).toHaveBeenCalledWith(persona);
  });

  /** Un perfil sin equipos ni ciudad visible no tiene detalle que mostrar. */
  it('sin detalle, muestra sólo el nombre', async () => {
    const { getByRole, getByText } = montar(async () => [
      { id: 'p-1', nombre: 'Sofía Núñez', detalle: null },
    ]);

    fireEvent.change(getByRole('searchbox'), { target: { value: 'nunez' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => expect(getByText('Sofía Núñez')).toBeTruthy());
  });

  /** Sin resultados hay que decir qué hacer, no sólo que no hay nadie. */
  it('sin resultados, muestra la salida que le pasaron', async () => {
    const { getByRole, getByText } = montar(async () => []);

    fireEvent.change(getByRole('searchbox'), { target: { value: 'martinez' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => expect(getByText(/invitala por correo/i)).toBeTruthy());
  });

  it('un fallo de la búsqueda se muestra con su motivo', async () => {
    const { getByRole, getByText } = montar(async () => {
      throw new Error('Demasiadas búsquedas. Probá de nuevo más tarde.');
    });

    fireEvent.change(getByRole('searchbox'), { target: { value: 'martinez' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => expect(getByText(/demasiadas búsquedas/i)).toBeTruthy());
  });
});
