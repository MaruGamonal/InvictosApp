// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const exito = vi.fn();
const error = vi.fn();
vi.mock('@/components/avisos/Avisos', () => ({
  useAvisos: () => ({ exito, error, cargando: vi.fn() }),
}));

import { PanelCompartirLink } from './PanelCompartirLink';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  exito.mockClear();
  error.mockClear();
});

const URL_TORNEO = 'https://app.ejemplo/torneo/t-1';

function montar() {
  return render(
    <PanelCompartirLink
      url={URL_TORNEO}
      titulo="Apertura Palermo F5"
      mensaje="Abrimos la inscripción para Apertura Palermo F5. Inscribí a tu equipo acá:"
    />,
  );
}

function conNavegador(extra: Record<string, unknown>) {
  vi.stubGlobal('navigator', { ...navigator, ...extra });
}

/**
 * El link de lo que se acaba de crear, con las tres formas de mandarlo.
 * Lo que se cuida: que el link se vea, que el texto llegue armado y que
 * en una computadora —sin panel nativo— compartir igual haga algo.
 */
describe('PanelCompartirLink', () => {
  it('muestra el link, sin el https://', () => {
    montar();
    expect(screen.getByText('app.ejemplo/torneo/t-1')).toBeTruthy();
  });

  it('copiar pone el link en el portapapeles y lo avisa', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    conNavegador({ clipboard: { writeText } });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(URL_TORNEO));
    expect(exito).toHaveBeenCalledWith('Link copiado.');
  });

  it('compartir abre el panel nativo con el texto y el link', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    conNavegador({ share });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Compartir' }));
    await waitFor(() =>
      expect(share).toHaveBeenCalledWith({
        title: 'Apertura Palermo F5',
        text: 'Abrimos la inscripción para Apertura Palermo F5. Inscribí a tu equipo acá:',
        url: URL_TORNEO,
      }),
    );
  });

  it('sin panel nativo (una computadora), compartir copia el link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    conNavegador({ share: undefined, clipboard: { writeText } });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Compartir' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(URL_TORNEO));
  });

  it('cerrar el panel nativo sin elegir no es un error', async () => {
    conNavegador({ share: vi.fn().mockRejectedValue(new Error('AbortError')) });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Compartir' }));
    await waitFor(() => expect(error).not.toHaveBeenCalled());
  });

  it('WhatsApp abre con el mensaje y el link ya escritos', () => {
    montar();
    const enlace = screen.getByRole('link', { name: 'WhatsApp' });
    const texto = new globalThis.URL(enlace.getAttribute('href')!).searchParams.get('text');
    expect(texto).toBe(
      `Abrimos la inscripción para Apertura Palermo F5. Inscribí a tu equipo acá: ${URL_TORNEO}`,
    );
    expect(enlace.getAttribute('target')).toBe('_blank');
  });
});
