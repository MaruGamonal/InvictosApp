/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Suma `team_member_joined` a `notificacion.tipo`: el aviso al capitán
 * de que alguien se sumó al equipo.
 *
 * **Por qué hace falta.** Desde que sumarse es inmediato, `solicitarIngreso`
 * avisa con ese tipo, pero el `CHECK` de la tabla no lo conocía. El vínculo
 * ya estaba confirmado cuando fallaba el aviso, así que la persona quedaba
 * adentro y aun así veía un error, y el capitán no se enteraba.
 *
 * Mismo tratamiento que `estado_vinculo_valido`: el `CHECK` original no
 * tiene nombre propio, se borra por el que le puso Postgres y se recrea
 * con uno explícito.
 */

const TIPOS_ANTERIORES = [
  'team_invitation',
  'team_join_requested',
  'team_join_resolved',
  'registration_received',
  'registration_resolved',
  'roster_required',
  'match_scheduled',
  'match_rescheduled',
  'result_pending_confirmation',
  'result_disputed',
  'tournament_published',
  'tournament_started',
  'tournament_finished',
  'tournament_cancelled',
  'tournament_rules_updated',
  'result_published',
];

const lista = (tipos) => tipos.map((tipo) => `'${tipo}'`).join(', ');

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
export const up = (pgm) => {
  pgm.sql(`
    ALTER TABLE notificacion DROP CONSTRAINT IF EXISTS notificacion_tipo_check;
    ALTER TABLE notificacion DROP CONSTRAINT IF EXISTS tipo_notificacion_valido;
    ALTER TABLE notificacion
      ADD CONSTRAINT tipo_notificacion_valido
      CHECK (tipo IN (${lista([...TIPOS_ANTERIORES, 'team_member_joined'])}));
  `);
};

/**
 * Los avisos de este tipo se borran: el `CHECK` anterior no los admite y
 * son avisos, no datos de los que dependa otra cosa.
 */
/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
export const down = (pgm) => {
  pgm.sql(`
    DELETE FROM notificacion WHERE tipo = 'team_member_joined';
    ALTER TABLE notificacion DROP CONSTRAINT IF EXISTS tipo_notificacion_valido;
    ALTER TABLE notificacion
      ADD CONSTRAINT notificacion_tipo_check
      CHECK (tipo IN (${lista(TIPOS_ANTERIORES)}));
  `);
};
