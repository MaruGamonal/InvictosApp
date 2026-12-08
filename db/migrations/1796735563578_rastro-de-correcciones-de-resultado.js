/**
 * Rastro de las correcciones de un resultado.
 *
 * `05` §5: "Se corrige un resultado ya cargado → la corrección es
 * visible y trazable (quién y cuándo). En un dominio donde el resultado
 * lo declara una de las partes, esconder una corrección es lo peor que
 * puede hacer el producto."
 *
 * Hasta acá `cargarResultado` sobrescribía el marcador y
 * `cargado_por_usuario_id`: se sabía quién había hecho la última carga,
 * no qué había antes ni que hubo un cambio. Cada corrección deja ahora
 * una fila con el marcador anterior y el nuevo, quién y cuándo. Sólo
 * correcciones: la primera carga no es un cambio de nada.
 *
 * Idempotente y con fecha posterior a la original (`1796162020331_…`)
 * por la misma razón que `penales-en-partidos-de-llave`: en la base de
 * pruebas compartida la tabla ya existe de cuando corrió con el nombre
 * anterior, y ese nombre quedaba antes de migraciones ya aplicadas.
 *
 * Nace sin permisos para `anon`/`authenticated` por los default
 * privileges que cierra `cerrar-permisos-de-los-roles-publicos`.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS correccion_resultado (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      partido_id uuid NOT NULL REFERENCES partido(id),
      goles_local_anterior integer NOT NULL,
      goles_visitante_anterior integer NOT NULL,
      penales_local_anterior integer,
      penales_visitante_anterior integer,
      goles_local_nuevo integer NOT NULL,
      goles_visitante_nuevo integer NOT NULL,
      penales_local_nuevo integer,
      penales_visitante_nuevo integer,
      corregido_por_usuario_id uuid REFERENCES usuario(id),
      fecha_correccion timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS correccion_resultado_partido ON correccion_resultado (partido_id, fecha_correccion);
  `);
};

/** @param pgm {import('node-pg-migrate').MigrationBuilder} */
export const down = (pgm) => {
  pgm.sql('DROP TABLE correccion_resultado');
};
