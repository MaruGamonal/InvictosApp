/**
 * Racha invicta y camino al score (gamificación, etapa 2). Las dos se
 * calculan al leer, con los resultados **confirmados** del equipo: un
 * resultado en disputa no cuenta hasta resolverse (UC-32). No hay
 * tablas nuevas.
 */

/** Umbrales de arranque del score (`06`, D-61): 10 partidos confirmados y 2 torneos. */
export const PARTIDOS_PARA_SCORE = 10;
export const TORNEOS_PARA_SCORE = 2;
/** La misma ventana del score (`recalcularScore.ts`). */
export const VENTANA_SCORE_MESES = 24;

/**
 * Desde cuántos partidos sin perder se muestra la racha. Con uno o dos
 * no es una racha, es un resultado: se ve recién cuando dice algo.
 */
export const RACHA_MINIMA_VISIBLE = 3;

export interface ResultadoConfirmado {
  golesPropios: number;
  golesRival: number;
}

/**
 * Partidos seguidos sin perder, contando desde el último. Invicto es
 * no perder: los empates suman. Se corta en la primera derrota.
 *
 * @param delMasNuevoAlMasViejo los resultados confirmados del equipo, ya ordenados.
 */
export function calcularRachaInvicta(delMasNuevoAlMasViejo: ResultadoConfirmado[]): number {
  let racha = 0;
  for (const r of delMasNuevoAlMasViejo) {
    if (r.golesPropios < r.golesRival) break;
    racha += 1;
  }
  return racha;
}

/** Si la racha se muestra: solo desde `RACHA_MINIMA_VISIBLE`, nunca una racha cortada. */
export function rachaVisible(racha: number): boolean {
  return racha >= RACHA_MINIMA_VISIBLE;
}

/** "Invicto hace 6 partidos". */
export function textoRacha(racha: number): string {
  return `Invicto hace ${racha} partidos`;
}

export interface CaminoAlScore {
  partidos: number;
  torneos: number;
  partidosNecesarios: number;
  torneosNecesarios: number;
}

export function armarCaminoAlScore(partidos: number, torneos: number): CaminoAlScore {
  return {
    partidos,
    torneos,
    partidosNecesarios: PARTIDOS_PARA_SCORE,
    torneosNecesarios: TORNEOS_PARA_SCORE,
  };
}

/** Si ya alcanza los dos umbrales de D-61. */
export function alcanzaUmbralDeScore(partidos: number, torneos: number): boolean {
  return partidos >= PARTIDOS_PARA_SCORE && torneos >= TORNEOS_PARA_SCORE;
}
