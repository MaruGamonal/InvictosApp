/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Hitos de jugadores y equipos (gamificación, etapa 3: M3, M4 y M7).
 *
 * **Qué es un hito.** Un hecho de la cancha con fecha y origen: "10
 * goles", "primer triunfo", "campeón". No es un puntaje y no compara a
 * nadie (D-10b, D-36b): cada fila dice qué se consiguió, cuándo y qué
 * partido o torneo lo dio.
 *
 * **Se rehace, no se acumula.** `recalcularHitos.ts` calcula de cero lo
 * que le corresponde a una persona o a un equipo con los resultados
 * confirmados, y compara con lo guardado: agrega lo que falta y borra lo
 * que ya no corresponde. Así un resultado corregido o una disputa
 * resuelta en contra rehacen los hitos solos (UC-32).
 *
 * `clave` es la identidad del hito dentro de su dueño: `goles_10` se
 * consigue una sola vez; `hat_trick:<partido>` o `campeon:<torneo>`, una
 * vez por partido o por torneo. Los índices únicos por dueño la cuidan.
 *
 * `recalculo_de_hitos` anota cuándo se recalculó cada dueño por última
 * vez, para que la tarea diaria (`/api/tareas/recalcular-hitos`) rote
 * como la del score: primero quien nunca se calculó.
 *
 * Además suma el aviso `milestone_reached` al `CHECK` de `notificacion`
 * y la categoría de preferencia `milestones`, para poder apagarlo.
 */

const TIPOS_DE_HITO = [
  // Jugador (M3)
  'primer_gol',
  'goles_10',
  'goles_25',
  'goles_50',
  'hat_trick',
  'figura_3',
  'partidos_10',
  'partidos_50',
  'partidos_100',
  'campeon',
  // Equipo (M4) — `campeon` es de los dos
  'primer_partido',
  'primer_triunfo',
  'primer_torneo_terminado',
  'torneos_5',
];

const TIPOS_DE_NOTIFICACION_ANTERIORES = [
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
  'team_member_joined',
];

const CATEGORIAS_ANTERIORES = [
  'team_invitation',
  'registration_status',
  'match_schedule',
  'followed_results',
  'tournament_started',
  'tournament_finished',
];

const lista = (valores) => valores.map((v) => `'${v}'`).join(', ');

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE hito (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      perfil_id uuid REFERENCES perfil_deportivo(id),
      equipo_id uuid REFERENCES equipo(id),
      tipo text NOT NULL CONSTRAINT tipo_de_hito_valido CHECK (tipo IN (${lista(TIPOS_DE_HITO)})),
      clave text NOT NULL,
      partido_id uuid REFERENCES partido(id) ON DELETE CASCADE,
      torneo_id uuid REFERENCES torneo(id),
      fecha timestamptz NOT NULL,
      creado_en timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT hito_de_un_solo_dueno CHECK ((perfil_id IS NULL) <> (equipo_id IS NULL))
    );

    CREATE UNIQUE INDEX hito_perfil_clave ON hito (perfil_id, clave) WHERE perfil_id IS NOT NULL;
    CREATE UNIQUE INDEX hito_equipo_clave ON hito (equipo_id, clave) WHERE equipo_id IS NOT NULL;
    -- Al corregir un partido hay que encontrar a quienes ganaron algo con él.
    CREATE INDEX hito_partido ON hito (partido_id) WHERE partido_id IS NOT NULL;

    CREATE TABLE recalculo_de_hitos (
      dueno_tipo text NOT NULL CHECK (dueno_tipo IN ('perfil', 'equipo')),
      dueno_id uuid NOT NULL,
      ultima_vez timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (dueno_tipo, dueno_id)
    );

    ALTER TABLE notificacion DROP CONSTRAINT IF EXISTS tipo_notificacion_valido;
    ALTER TABLE notificacion
      ADD CONSTRAINT tipo_notificacion_valido
      CHECK (tipo IN (${lista([...TIPOS_DE_NOTIFICACION_ANTERIORES, 'milestone_reached'])}));

    ALTER TABLE preferencia_notificacion
      DROP CONSTRAINT IF EXISTS preferencia_notificacion_categoria_check;
    ALTER TABLE preferencia_notificacion DROP CONSTRAINT IF EXISTS categoria_de_preferencia_valida;
    ALTER TABLE preferencia_notificacion
      ADD CONSTRAINT categoria_de_preferencia_valida
      CHECK (categoria IN (${lista([...CATEGORIAS_ANTERIORES, 'milestones'])}));
  `);

  // La tarea diaria que completa hitos sin avisar (los históricos, y lo
  // que un evento se haya perdido). Mismo molde que `recalcular-score`:
  // host y secreto del Vault, y nada si la base no los tiene.
  pgm.sql(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
         AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'supabase_vault') THEN
        PERFORM cron.schedule(
          'recalcular-hitos',
          '40 4 * * *',
          $job$
          SELECT net.http_post(
            url := (
              SELECT decrypted_secret FROM vault.decrypted_secrets
              WHERE name = 'host_canonico'
              ORDER BY created_at DESC
              LIMIT 1
            ) || '/api/tareas/recalcular-hitos',
            headers := jsonb_build_object(
              'Authorization', 'Bearer ' || (
                SELECT decrypted_secret FROM vault.decrypted_secrets
                WHERE name = 'cron_secret'
                ORDER BY created_at DESC
                LIMIT 1
              ),
              'Content-Type', 'application/json'
            ),
            body := '{}'::jsonb,
            timeout_milliseconds := 65000
          )
          WHERE EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'host_canonico');
          $job$
        );
      END IF;
    END
    $$;
  `);
};

/**
 * Borra los hitos y sus avisos: se pueden recalcular enteros desde los
 * resultados, no son datos que se pierdan.
 */
/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
export const down = (pgm) => {
  pgm.sql(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule('recalcular-hitos');
      END IF;
    END
    $$;

    DELETE FROM notificacion WHERE tipo = 'milestone_reached';
    ALTER TABLE notificacion DROP CONSTRAINT IF EXISTS tipo_notificacion_valido;
    ALTER TABLE notificacion
      ADD CONSTRAINT tipo_notificacion_valido
      CHECK (tipo IN (${lista(TIPOS_DE_NOTIFICACION_ANTERIORES)}));

    DELETE FROM preferencia_notificacion WHERE categoria = 'milestones';
    ALTER TABLE preferencia_notificacion DROP CONSTRAINT IF EXISTS categoria_de_preferencia_valida;
    ALTER TABLE preferencia_notificacion
      ADD CONSTRAINT preferencia_notificacion_categoria_check
      CHECK (categoria IN (${lista(CATEGORIAS_ANTERIORES)}));

    DROP TABLE IF EXISTS recalculo_de_hitos;
    DROP TABLE IF EXISTS hito;
  `);
};
