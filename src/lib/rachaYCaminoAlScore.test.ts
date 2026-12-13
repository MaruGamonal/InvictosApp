import { describe, expect, it } from 'vitest';
import {
  alcanzaUmbralDeScore,
  calcularRachaInvicta,
  rachaVisible,
  textoRacha,
} from './rachaYCaminoAlScore';

const g = (golesPropios: number, golesRival: number) => ({ golesPropios, golesRival });

describe('racha invicta', () => {
  it('cuenta los partidos sin perder desde el último', () => {
    expect(calcularRachaInvicta([g(2, 0), g(1, 0), g(3, 1), g(0, 2), g(4, 0)])).toBe(3);
  });

  it('los empates suman: invicto es no perder', () => {
    expect(calcularRachaInvicta([g(1, 1), g(0, 0), g(2, 1)])).toBe(3);
  });

  it('si el último partido fue una derrota, no hay racha', () => {
    expect(calcularRachaInvicta([g(0, 1), g(3, 0), g(2, 0)])).toBe(0);
  });

  it('sin partidos, cero', () => {
    expect(calcularRachaInvicta([])).toBe(0);
  });

  it('se muestra recién desde 3 partidos', () => {
    expect(rachaVisible(2)).toBe(false);
    expect(rachaVisible(3)).toBe(true);
    expect(textoRacha(6)).toBe('Invicto hace 6 partidos');
  });
});

describe('umbral del score (D-61)', () => {
  it('hacen falta los dos: 10 partidos y 2 torneos', () => {
    expect(alcanzaUmbralDeScore(10, 2)).toBe(true);
    expect(alcanzaUmbralDeScore(9, 2)).toBe(false);
    expect(alcanzaUmbralDeScore(25, 1)).toBe(false);
  });
});
