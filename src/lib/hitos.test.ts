import { describe, expect, it } from 'vitest';
import {
  calcularHitosDeEquipo,
  calcularHitosDeJugador,
  diferenciaDeHitos,
  hitoMasImportante,
  textoDelAviso,
  type PartidoDelJugador,
} from './hitos';

function partidos(golesPorPartido: number[], figuras: number[] = []): PartidoDelJugador[] {
  return golesPorPartido.map((goles, i) => ({
    partidoId: `p${i + 1}`,
    torneoId: 't1',
    fecha: `2026-01-${String(i + 1).padStart(2, '0')}T20:00:00.000Z`,
    goles,
    fueFigura: figuras.includes(i + 1),
  }));
}

const claves = (h: { clave: string }[]) => h.map((x) => x.clave).sort();

describe('hitos del jugador', () => {
  it('el primer gol es del partido en que lo hizo', () => {
    const hitos = calcularHitosDeJugador(partidos([0, 0, 1]), []);
    expect(hitos).toEqual([
      expect.objectContaining({ tipo: 'primer_gol', clave: 'primer_gol', partidoId: 'p3' }),
    ]);
  });

  it('el umbral de 10 goles es del partido que lo cruzó, aunque lo pase de largo', () => {
    const hitos = calcularHitosDeJugador(partidos([4, 4, 5]), []);
    const diez = hitos.find((h) => h.tipo === 'goles_10');
    expect(diez?.partidoId).toBe('p3');
  });

  it('un hat-trick se gana una vez por partido', () => {
    const hitos = calcularHitosDeJugador(partidos([3, 0, 4]), []);
    expect(hitos.filter((h) => h.tipo === 'hat_trick').map((h) => h.clave)).toEqual([
      'hat_trick:p1',
      'hat_trick:p3',
    ]);
  });

  it('3 veces figura, en el partido de la tercera', () => {
    const hitos = calcularHitosDeJugador(partidos([0, 0, 0, 0], [1, 2, 4]), []);
    expect(hitos.find((h) => h.tipo === 'figura_3')?.partidoId).toBe('p4');
  });

  it('10 partidos jugados, aunque no haya hecho goles', () => {
    const hitos = calcularHitosDeJugador(partidos(Array(10).fill(0)), []);
    expect(claves(hitos)).toEqual(['partidos_10']);
    expect(hitos[0]!.partidoId).toBe('p10');
  });

  it('campeón, una vez por torneo', () => {
    const hitos = calcularHitosDeJugador(
      [],
      [
        { torneoId: 't1', fecha: '2026-02-01T00:00:00.000Z' },
        { torneoId: 't2', fecha: '2026-06-01T00:00:00.000Z' },
      ],
    );
    expect(claves(hitos)).toEqual(['campeon:t1', 'campeon:t2']);
  });

  it('no hay hitos por tarjetas ni nada negativo: sin goles ni partidos, nada', () => {
    expect(calcularHitosDeJugador([], [])).toEqual([]);
  });
});

describe('hitos del equipo', () => {
  const partido = (n: number, propios: number, rival: number) => ({
    partidoId: `p${n}`,
    torneoId: 't1',
    fecha: `2026-01-0${n}T20:00:00.000Z`,
    golesPropios: propios,
    golesRival: rival,
  });

  it('primer partido y primer triunfo, cada uno en su partido', () => {
    const hitos = calcularHitosDeEquipo([partido(1, 0, 2), partido(2, 1, 1), partido(3, 2, 0)], []);
    expect(hitos.find((h) => h.tipo === 'primer_partido')?.partidoId).toBe('p1');
    expect(hitos.find((h) => h.tipo === 'primer_triunfo')?.partidoId).toBe('p3');
  });

  it('el empate no es triunfo', () => {
    const hitos = calcularHitosDeEquipo([partido(1, 1, 1)], []);
    expect(claves(hitos)).toEqual(['primer_partido']);
  });

  it('primer torneo terminado, 5 torneos y campeón', () => {
    const torneos = [1, 2, 3, 4, 5].map((n) => ({
      torneoId: `t${n}`,
      fecha: `2026-0${n}-01T00:00:00.000Z`,
      fueCampeon: n === 2,
    }));
    const hitos = calcularHitosDeEquipo([], torneos);
    expect(claves(hitos)).toEqual(['campeon:t2', 'primer_torneo_terminado', 'torneos_5']);
    expect(hitos.find((h) => h.tipo === 'torneos_5')?.torneoId).toBe('t5');
  });
});

describe('diferencia entre lo guardado y lo calculado', () => {
  it('agrega lo nuevo, deja lo que sigue igual y borra lo que ya no corresponde', () => {
    const calculados = calcularHitosDeJugador(partidos([1, 3]), []);
    const { agregar, borrar } = diferenciaDeHitos(
      [
        { id: 'h1', clave: 'primer_gol', partidoId: 'p1', torneoId: 't1' },
        { id: 'h2', clave: 'goles_10', partidoId: 'p9', torneoId: 't1' },
      ],
      calculados,
    );
    expect(agregar.map((h) => h.clave)).toEqual(['hat_trick:p2']);
    expect(borrar).toEqual(['h2']);
  });

  it('si un hito cambió de partido (se corrigió uno anterior), se rehace', () => {
    const calculados = calcularHitosDeJugador(partidos([0, 1]), []);
    const { agregar, borrar } = diferenciaDeHitos(
      [{ id: 'h1', clave: 'primer_gol', partidoId: 'p1', torneoId: 't1' }],
      calculados,
    );
    expect(agregar.map((h) => [h.clave, h.partidoId])).toEqual([['primer_gol', 'p2']]);
    expect(borrar).toEqual(['h1']);
  });
});

describe('avisos', () => {
  it('de varios hitos de un mismo partido, se avisa el más importante', () => {
    expect(
      hitoMasImportante([{ tipo: 'primer_gol' }, { tipo: 'hat_trick' }, { tipo: 'partidos_10' }])
        ?.tipo,
    ).toBe('hat_trick');
  });

  it('el texto del aviso habla a la persona o nombra al equipo', () => {
    expect(textoDelAviso('goles_10', null)).toBe('Llegaste a 10 goles');
    expect(textoDelAviso('campeon', 'Los Pibes')).toBe('Los Pibes salió campeón');
    expect(textoDelAviso('campeon', null)).toBe('Saliste campeón');
  });
});
