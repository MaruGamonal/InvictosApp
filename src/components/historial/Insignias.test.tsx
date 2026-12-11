// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Insignias, type InsigniaDeHito } from './Insignias';

const hito = (over: Partial<InsigniaDeHito>): InsigniaDeHito => ({
  id: 'h',
  tipo: 'primer_gol',
  fecha: '2026-05-10T22:00:00.000Z',
  partidoId: 'p-1',
  torneoId: 't-1',
  torneoNombre: 'Apertura',
  ...over,
});

afterEach(cleanup);

describe('Insignias', () => {
  it('cada insignia lleva al partido que la dio, con su fecha y su torneo', () => {
    const { getByRole } = render(<Insignias hitos={[hito({})]} />);
    const enlace = getByRole('link', { name: /Primer gol/ });
    expect(enlace.getAttribute('href')).toBe('/torneo/t-1/partido/p-1');
    expect(enlace.textContent).toContain('10 may 2026');
    expect(enlace.textContent).toContain('Apertura');
  });

  it('las repetidas van juntas, con cuántas veces', () => {
    const { getAllByRole, getByText } = render(
      <Insignias
        hitos={[
          hito({ id: 'a', tipo: 'hat_trick', partidoId: 'p-3' }),
          hito({ id: 'b', tipo: 'hat_trick', partidoId: 'p-2' }),
        ]}
      />,
    );
    expect(getAllByRole('listitem')).toHaveLength(1);
    expect(getByText('×2')).toBeTruthy();
    // La más reciente manda el enlace.
    expect(getAllByRole('link')[0]!.getAttribute('href')).toBe('/torneo/t-1/partido/p-3');
  });

  it('un campeonato lleva al torneo', () => {
    const { getByRole } = render(
      <Insignias hitos={[hito({ tipo: 'campeon', partidoId: null })]} />,
    );
    expect(getByRole('link', { name: /Campeón/ }).getAttribute('href')).toBe('/torneo/t-1');
  });
});
