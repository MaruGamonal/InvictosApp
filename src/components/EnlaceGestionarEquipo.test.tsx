// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { EnlaceGestionarEquipo } from './EnlaceGestionarEquipo';

function responderCon(roles: string[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, data: { roles } }) }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('EnlaceGestionarEquipo', () => {
  it('sin vínculo con el equipo no muestra nada', async () => {
    responderCon([]);
    const { container } = render(<EnlaceGestionarEquipo equipoId="e-1" />);
    await waitFor(() => expect(container.firstChild).toBeNull());
  });

  /**
   * Reportado en vivo: "no veo la opción de gestionar equipo en un
   * equipo en el que estoy como jugador". El permiso ya estaba abierto
   * —el equipo se gestiona entre todos— y este enlace seguía decidiendo
   * por rol: al jugador le ofrecía "Dejar equipo".
   */
  it.each(['captain', 'delegate', 'player', 'coach'])(
    'a cualquier integrante (%s) le ofrece gestionar',
    async (rol) => {
      responderCon([rol]);
      const { findByRole, queryByRole } = render(<EnlaceGestionarEquipo equipoId="e-1" />);
      const enlace = await findByRole('link', { name: 'Gestionar equipo' });
      expect(enlace).toHaveAttribute('href', '/equipo/e-1/gestionar');
      expect(queryByRole('link', { name: 'Dejar equipo' })).toBeNull();
    },
  );

  it('el enlace para completar un dato también es de todo el plantel', async () => {
    responderCon(['player']);
    const { findByRole } = render(
      <EnlaceGestionarEquipo equipoId="e-1" completar="Cargar ciudad y modalidad" />,
    );
    const enlace = await findByRole('link', { name: 'Cargar ciudad y modalidad' });
    expect(enlace).toHaveAttribute('href', '/equipo/e-1/gestionar');
  });
});
