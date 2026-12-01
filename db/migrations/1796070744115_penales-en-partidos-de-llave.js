/**
 * Penales en los partidos de llave.
 *
 * En eliminación directa un empate no define nada, y no había dónde
 * anotar cómo se definió: `cargarResultado` aceptaba un 1 a 1 en una
 * semifinal y `generarFixture` después no podía armar la final ("terminó
 * empatado y no tiene ganador definido"). La única salida era mentir el
 * marcador, que es justo lo que este producto no puede hacer (`05`,
 * principio 6).
 *
 * Los penales van **aparte** del marcador y no lo reemplazan: el partido
 * terminó 1 a 1 y se definió 4 a 3 por penales. Así lo cuenta la gente y
 * así no ensucian goles, goleadores ni diferencia de gol (en una llave
 * no hay tabla, pero el historial del equipo sí suma goles).
 *
 * Los dos juntos o ninguno, y nunca iguales: un empate en los penales
 * tampoco define nada.
 */

export const up = (pgm) => {
  pgm.sql(`
    ALTER TABLE partido
      ADD COLUMN penales_local integer CHECK (penales_local >= 0),
      ADD COLUMN penales_visitante integer CHECK (penales_visitante >= 0),
      ADD CONSTRAINT partido_penales_completos_y_distintos CHECK (
        (penales_local IS NULL AND penales_visitante IS NULL)
        OR (penales_local IS NOT NULL AND penales_visitante IS NOT NULL
            AND penales_local <> penales_visitante)
      )
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    ALTER TABLE partido
      DROP CONSTRAINT partido_penales_completos_y_distintos,
      DROP COLUMN penales_local,
      DROP COLUMN penales_visitante
  `);
};
