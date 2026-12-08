import { describe, expect, it } from 'vitest';
import { cuandoYDonde, ordenarParaCargar } from './_formatoPartido';

describe('ordenarParaCargar', () => {
  /** El árbitro no busca: el partido que se está jugando queda primero. */
  it('primero los programados, del más próximo; después los sin día, por fecha', () => {
    const orden = ordenarParaCargar([
      { id: 'sin-dia-f2', numeroFecha: 2, fechaHoraProgramada: null },
      { id: 'tarde', numeroFecha: 3, fechaHoraProgramada: '2026-12-13T20:00:00.000Z' },
      { id: 'sin-dia-f1', numeroFecha: 1, fechaHoraProgramada: null },
      { id: 'temprano', numeroFecha: 3, fechaHoraProgramada: '2026-12-13T18:00:00.000Z' },
    ]).map((p) => p.id);
    expect(orden).toEqual(['temprano', 'tarde', 'sin-dia-f1', 'sin-dia-f2']);
  });
});

describe('cuandoYDonde', () => {
  it('fecha del fixture, día y hora en Argentina, y cancha', () => {
    expect(
      cuandoYDonde({
        numeroFecha: 3,
        fechaHoraProgramada: '2026-12-13T18:00:00.000Z',
        sedeNombre: 'Cancha 2',
      }),
    ).toMatch(/^Fecha 3 · dom\.? 13\/12 15:00 · Cancha 2$/);
  });

  it('sin día ni cancha, sólo la fecha del fixture', () => {
    expect(cuandoYDonde({ numeroFecha: 1, fechaHoraProgramada: null, sedeNombre: null })).toBe(
      'Fecha 1',
    );
  });
});
