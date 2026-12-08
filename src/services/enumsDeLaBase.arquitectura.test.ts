import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MODALIDADES } from '@/lib/modalidades';
import { TIPOS_NOTIFICACION } from './notificaciones/tipos';

/**
 * Cada lista de valores que vive en TypeScript tiene un `CHECK` en la
 * base que dice lo mismo, y si se separan el síntoma es siempre el
 * mismo y siempre confuso: la aplicación ofrece un valor que el
 * `INSERT` rechaza con un error que no nombra la columna.
 *
 * **Pasó dos veces en una semana.** Con `f6`, atajado antes de salir.
 * Con `team_member_joined`, no: el vínculo ya estaba confirmado cuando
 * fallaba el aviso, así que quien se sumaba quedaba adentro y aun así
 * veía un error, y el capitán no se enteraba.
 *
 * **Por qué ejecutar las migraciones y no leerlas.** La primera versión
 * de esto buscaba `IN ('a', 'b')` con una expresión regular sobre el
 * texto del archivo, y eso sólo funciona si la lista está escrita
 * literal. Una migración que la arma con una constante —como la de
 * `team_member_joined`— se vuelve invisible, y un guardia que no ve el
 * caso que vino a cuidar es peor que ninguno. Corriendo cada `up`
 * contra un `pgm` que sólo anota el SQL, da igual cómo se construya.
 *
 * Vive bajo `services` y no bajo `lib` por `boundaries/dependencies`:
 * necesita las dos listas, y `lib` no puede importar de `services`.
 */

const DIRECTORIO = join(process.cwd(), 'db/migrations');

/** Un `pgm` que no hace nada y anota el SQL que le pasan. */
function recolectorDeSql(): { sql: string[]; pgm: unknown } {
  const sql: string[] = [];
  const pgm: unknown = new Proxy(
    { sql: (texto: string) => sql.push(texto) },
    {
      get: (destino: Record<string, unknown>, clave: string) =>
        clave in destino ? destino[clave] : () => undefined,
    },
  );
  return { sql, pgm };
}

async function sqlDeTodasLasMigraciones(): Promise<string[]> {
  const archivos = readdirSync(DIRECTORIO)
    .filter((nombre) => nombre.endsWith('.js'))
    .sort();
  const todo: string[] = [];
  for (const nombre of archivos) {
    const modulo = await import(pathToFileURL(join(DIRECTORIO, nombre)).href);
    const { sql, pgm } = recolectorDeSql();
    // Una migración que no corra con el `pgm` de mentira no aporta SQL,
    // y eso se nota abajo: si ninguna definió el `CHECK` buscado, el
    // test falla en vez de dar por bueno el silencio.
    try {
      modulo.up?.(pgm);
    } catch {
      /* el `up` pidió algo que el recolector no imita */
    }
    todo.push(...sql);
  }
  return todo;
}

/** Los valores del último `CHECK (<columna> IN (...))` que se haya definido. */
function valoresDelCheck(sql: string[], columna: string): string[] | null {
  const patron = new RegExp(`\\b${columna}\\s+IN\\s*\\(([^)]*)\\)`, 'gi');
  let ultimo: string | null = null;
  for (const texto of sql) {
    for (const coincidencia of texto.matchAll(patron)) ultimo = coincidencia[1]!;
  }
  if (ultimo === null) return null;
  return [...ultimo.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]!).sort();
}

describe('las listas de TypeScript y los CHECK de la base dicen lo mismo', () => {
  it.each([
    ['modalidad', () => [...MODALIDADES]],
    ['tipo', () => [...TIPOS_NOTIFICACION]],
  ])('%s', async (columna, enTypeScript) => {
    const enLaBase = valoresDelCheck(await sqlDeTodasLasMigraciones(), columna);
    expect(enLaBase, `ninguna migración define el CHECK de "${columna}"`).not.toBeNull();
    expect(enLaBase).toEqual(enTypeScript().sort());
  });
});
