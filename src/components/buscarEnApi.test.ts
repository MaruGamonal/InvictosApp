import { afterEach, describe, expect, it, vi } from 'vitest';
import { buscarEnApi } from './buscarEnApi';

function responder(cuerpo: unknown, ok = true) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok, json: async () => cuerpo })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('buscarEnApi', () => {
  /**
   * La envoltura es `{ ok, data }` (`10`, 2.4). Leerla mal no da error:
   * deja la lista vacía y la pantalla dice que no existe nadie, que es
   * la respuesta equivocada más creíble que puede dar un buscador.
   */
  it('lee la lista de dentro de `data`', async () => {
    responder({ ok: true, data: { personas: [{ id: 'u-1' }] } });
    const señal = new AbortController().signal;
    await expect(buscarEnApi('/x', 'personas', señal, 'falló')).resolves.toEqual([{ id: 'u-1' }]);
  });

  it('no confunde el cuerpo pelado con la envoltura', async () => {
    responder({ personas: [{ id: 'u-1' }] });
    const señal = new AbortController().signal;
    await expect(buscarEnApi('/x', 'personas', señal, 'falló')).resolves.toEqual([]);
  });

  it('un fallo lanza con el motivo del servidor', async () => {
    responder({ ok: false, error: { mensaje: 'Demasiadas búsquedas.' } }, false);
    const señal = new AbortController().signal;
    await expect(buscarEnApi('/x', 'personas', señal, 'falló')).rejects.toThrow(
      'Demasiadas búsquedas.',
    );
  });

  it('sin motivo del servidor, usa el genérico', async () => {
    responder(null, false);
    const señal = new AbortController().signal;
    await expect(buscarEnApi('/x', 'personas', señal, 'No pudimos buscar.')).rejects.toThrow(
      'No pudimos buscar.',
    );
  });
});
