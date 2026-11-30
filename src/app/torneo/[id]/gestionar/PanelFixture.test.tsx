// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PanelFixture } from './PanelFixture';
import styles from './pagina.module.css';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FASE = {
  id: 'fase-1',
  nombre: 'Fase única',
  tipoFase: 'league' as const,
  orden: 1,
  cantidadGrupos: 1,
};

describe('PanelFixture', () => {
  it('sin fixture todavía, "Generar fixture" es la acción principal', () => {
    render(<PanelFixture fases={[FASE]} equipoNombres={{}} />);
    const boton = screen.getByRole('button', { name: 'Generar fixture' });
    expect(boton.className).not.toContain(styles.botonSecundarioChico);
  });

  /**
   * Con el fixture armado, generar es reemplazarlo: era el botón relleno
   * de arriba de todo en un torneo en curso (revisión de diseño, quinta
   * corrida).
   */
  it('con el fixture ya armado, ofrece regenerarlo como acción secundaria', () => {
    render(<PanelFixture fases={[FASE]} equipoNombres={{}} fasesConFixture={['fase-1']} />);
    expect(screen.queryByRole('button', { name: 'Generar fixture' })).toBeNull();
    const boton = screen.getByRole('button', { name: 'Regenerar fixture' });
    expect(boton.className).toContain(styles.botonSecundarioChico);
  });

  /** Lo que se pierde al regenerar es una advertencia, no una aclaración neutra. */
  it('avisa en color de advertencia que se pierden los resultados cargados', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          ok: true,
          data: { partidos: [], asignacionesGrupo: [], partidosJugadosQueSePerderian: 2 },
        }),
      }),
    );
    render(<PanelFixture fases={[FASE]} equipoNombres={{}} fasesConFixture={['fase-1']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Regenerar fixture' }));
    const aviso = await waitFor(() => screen.getByText(/confirmar los reemplaza y se pierden/));
    expect(aviso.className).toContain(styles.avisoAdvertencia);
  });
});
