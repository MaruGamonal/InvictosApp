/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Suma «Fútbol 6» a las modalidades.
 *
 * Las modalidades viven en dos lados y los dos tienen que decir lo
 * mismo: la lista de `src/lib/modalidades.ts`, que gobierna los
 * formularios y los esquemas de validación, y el `CHECK` de estas dos
 * columnas, que es lo que de verdad impide guardar un valor inventado.
 * Si sólo se agrega arriba, la opción aparece en el formulario y la
 * base rechaza el `INSERT` con un error que no nombra la modalidad por
 * ningún lado.
 *
 * Los `CHECK` se crearon sin nombre dentro del `CREATE TABLE`, así que
 * Postgres les puso el suyo —`<tabla>_<columna>_check`—. Se borran por
 * ese nombre y se vuelven a crear con uno explícito, para que la
 * próxima modalidad no tenga que adivinarlo.
 *
 * `modalidad_habitual` del equipo acepta `NULL` («Sin definir») y el
 * `CHECK` no lo toca: en Postgres una condición que da `NULL` no
 * rechaza la fila.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
export const up = (pgm) => {
  pgm.sql(`
    ALTER TABLE equipo DROP CONSTRAINT IF EXISTS equipo_modalidad_habitual_check;
    ALTER TABLE equipo DROP CONSTRAINT IF EXISTS modalidad_habitual_valida;
    ALTER TABLE equipo
      ADD CONSTRAINT modalidad_habitual_valida
      CHECK (modalidad_habitual IN ('f5', 'f6', 'f7', 'f8', 'f9', 'f11'));

    ALTER TABLE torneo DROP CONSTRAINT IF EXISTS torneo_modalidad_check;
    ALTER TABLE torneo DROP CONSTRAINT IF EXISTS modalidad_valida;
    ALTER TABLE torneo
      ADD CONSTRAINT modalidad_valida
      CHECK (modalidad IN ('f5', 'f6', 'f7', 'f8', 'f9', 'f11'));
  `);
};

/**
 * Vuelve a la lista anterior. Falla si ya hay filas en `f6`, y está
 * bien que falle: borrarlas en silencio sería perder torneos y equipos
 * de gente real para revertir un cambio de catálogo.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
export const down = (pgm) => {
  pgm.sql(`
    ALTER TABLE equipo DROP CONSTRAINT IF EXISTS modalidad_habitual_valida;
    ALTER TABLE equipo
      ADD CONSTRAINT equipo_modalidad_habitual_check
      CHECK (modalidad_habitual IN ('f5', 'f7', 'f8', 'f9', 'f11'));

    ALTER TABLE torneo DROP CONSTRAINT IF EXISTS modalidad_valida;
    ALTER TABLE torneo
      ADD CONSTRAINT torneo_modalidad_check
      CHECK (modalidad IN ('f5', 'f7', 'f8', 'f9', 'f11'));
  `);
};
