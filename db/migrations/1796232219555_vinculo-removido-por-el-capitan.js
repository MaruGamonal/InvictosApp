/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Suma `removed` a `integrante_equipo.estado_vinculo`: la baja que
 * decidió el capitán, distinta de `left`, que es irse por propia
 * voluntad.
 *
 * **Por qué hace falta.** Sumarse a un equipo pasa a ser inmediato, sin
 * que el capitán autorice, y el remedio para quien no corresponde es
 * que el capitán lo saque. Ese remedio no sirve si la persona puede
 * volver a entrar sola: `upsertVinculo` reactiva la misma fila desde
 * cualquier estado terminal, así que sacar y volver a sumarse sería un
 * bucle que el capitán no puede ganar.
 *
 * Con `removed` aparte, sumarse solo no revive esa fila: para volver,
 * hace falta que el capitán invite. Irse por cuenta propia (`left`) no
 * cierra nada, porque ahí no hubo ninguna decisión que respetar.
 *
 * El `CHECK` original se creó sin nombre dentro del `CREATE TABLE`, así
 * que se borra por el nombre que le puso Postgres y se recrea con uno
 * explícito.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
export const up = (pgm) => {
  pgm.sql(`
    ALTER TABLE integrante_equipo DROP CONSTRAINT IF EXISTS integrante_equipo_estado_vinculo_check;
    ALTER TABLE integrante_equipo DROP CONSTRAINT IF EXISTS estado_vinculo_valido;
    ALTER TABLE integrante_equipo
      ADD CONSTRAINT estado_vinculo_valido
      CHECK (estado_vinculo IN ('invited', 'requested', 'active', 'left', 'declined', 'cancelled', 'removed'));
  `);
};

/**
 * Las bajas decididas por el capitán vuelven a `left`, que es lo que
 * eran antes. Se pierde la distinción —y con ella el bloqueo de volver
 * a entrar solo— pero no se pierde ninguna fila.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
export const down = (pgm) => {
  pgm.sql(`
    UPDATE integrante_equipo SET estado_vinculo = 'left' WHERE estado_vinculo = 'removed';

    ALTER TABLE integrante_equipo DROP CONSTRAINT IF EXISTS estado_vinculo_valido;
    ALTER TABLE integrante_equipo
      ADD CONSTRAINT integrante_equipo_estado_vinculo_check
      CHECK (estado_vinculo IN ('invited', 'requested', 'active', 'left', 'declined', 'cancelled'));
  `);
};
