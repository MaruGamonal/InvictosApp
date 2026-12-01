// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { BuscadorDePersonas } from './BuscadorDePersonas';

const ORG = '11111111-1111-1111-1111-111111111111';

function montar(alElegir = vi.fn()) {
  const utilidades = render(
    <BuscadorDePersonas id="buscar" organizacionId={ORG} alElegir={alElegir} />,
  );
  return { ...utilidades, alElegir };
}

function responderCon(personas: unknown[]) {
  return vi.fn(async () => ({
    ok: true,
    json: async () => ({ ok: true, data: { personas } }),
  })) as unknown as typeof fetch;
}

beforeEach(() => {
  // `shouldAdvanceTime` o `waitFor` se cuelga: espera con temporizadores
  // reales mientras el componente usa los falsos.
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanup();
});

describe('BuscadorDePersonas', () => {
  /** Con dos letras se recorre el padrón entero: ni siquiera pregunta. */
  it('no busca con menos de tres letras', async () => {
    const fetchFalso = responderCon([]);
    vi.stubGlobal('fetch', fetchFalso);
    const { getByRole } = montar();

    fireEvent.change(getByRole('searchbox'), { target: { value: 'ma' } });
    await vi.advanceTimersByTimeAsync(500);

    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('muestra el nombre y el correo tapado, y devuelve la persona elegida', async () => {
    vi.stubGlobal(
      'fetch',
      responderCon([
        {
          usuarioId: 'u-9',
          nombreCompleto: 'Lucía Martínez',
          emailEnmascarado: 'lu08•••••@gmail.com',
        },
      ]),
    );
    const { getByRole, getByText, alElegir } = montar();

    fireEvent.change(getByRole('searchbox'), { target: { value: 'martinez' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => expect(getByText('Lucía Martínez')).toBeTruthy());
    expect(getByText('lu08•••••@gmail.com')).toBeTruthy();

    fireEvent.click(getByText('Lucía Martínez'));
    expect(alElegir).toHaveBeenCalledWith({
      usuarioId: 'u-9',
      nombreCompleto: 'Lucía Martínez',
      emailEnmascarado: 'lu08•••••@gmail.com',
    });
  });

  /**
   * Sin resultados hay que decir qué hacer, no sólo que no hay nadie:
   * la salida es el campo de correo que está más abajo.
   */
  it('sin resultados, manda al camino del correo', async () => {
    vi.stubGlobal('fetch', responderCon([]));
    const { getByRole, getByText } = montar();

    fireEvent.change(getByRole('searchbox'), { target: { value: 'martinez' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => expect(getByText(/invitala por correo/i)).toBeTruthy());
  });

  /**
   * La envoltura de la API es `{ ok, data }`. Si se lee mal esa clave
   * no hay error: la lista queda vacía y la pantalla dice que no existe
   * nadie, que es la respuesta equivocada más creíble que puede dar un
   * buscador.
   */
  it('lee los resultados de `data`, no del cuerpo pelado', async () => {
    vi.stubGlobal(
      'fetch',
      responderCon([
        { usuarioId: 'u-1', nombreCompleto: 'Ana Quiroga', emailEnmascarado: 'an•••••@x.com' },
      ]),
    );
    const { getByRole, getByText, queryByText } = montar();

    fireEvent.change(getByRole('searchbox'), { target: { value: 'quiroga' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => expect(getByText('Ana Quiroga')).toBeTruthy());
    expect(queryByText(/invitala por correo/i)).toBeNull();
  });
});
