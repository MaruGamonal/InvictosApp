import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { obtenerEtiqueta } from './etiquetas';
import { MODALIDADES, OPCIONES_DE_MODALIDAD } from './modalidades';

describe('modalidades', () => {
  it('todas tienen etiqueta visible, y las opciones salen de ahí', () => {
    expect(OPCIONES_DE_MODALIDAD.map((o) => o.valor)).toEqual([...MODALIDADES]);
    for (const { valor, etiqueta } of OPCIONES_DE_MODALIDAD) {
      expect(etiqueta).toBe(obtenerEtiqueta('torneo.modalidad', valor).etiqueta);
      expect(etiqueta).not.toBe(valor);
    }
  });

  /**
   * La lista de arriba gobierna los formularios y la validación; el
   * `CHECK` de la base es lo que de verdad impide guardar un valor
   * inventado. Si se separan, el síntoma es una opción que se ofrece en
   * pantalla y que el `INSERT` rechaza con un error que no nombra la
   * modalidad por ningún lado.
   *
   * Se lee la última migración que redefine cada `CHECK`, que es la que
   * quedó mandando en la base.
   */
  it('coincide con el CHECK vigente en la base', () => {
    const directorio = join(process.cwd(), 'db/migrations');
    const archivos = readdirSync(directorio)
      .filter((nombre) => nombre.endsWith('.js'))
      .sort();

    for (const columna of ['modalidad_habitual', 'modalidad'] as const) {
      // `modalidad IN` también matchea `modalidad_habitual IN`, así que
      // el patrón exige el límite de palabra.
      const patron = new RegExp(`\\b${columna}\\s+IN\\s*\\(([^)]*)\\)`, 'g');
      let ultima: string | null = null;
      for (const nombre of archivos) {
        const contenido = readFileSync(join(directorio, nombre), 'utf8');
        // Sólo el `up`: el `down` de una migración que agrega una
        // modalidad vuelve a la lista anterior, y esa no es la que
        // queda en la base.
        const soloUp = contenido.split('export const down')[0]!;
        for (const coincidencia of soloUp.matchAll(patron)) {
          ultima = coincidencia[1]!;
        }
      }

      expect(ultima, `ninguna migración define el CHECK de ${columna}`).not.toBeNull();
      const valores = [...ultima!.matchAll(/'([a-z0-9]+)'/g)].map((m) => m[1]);
      expect(valores.sort()).toEqual([...MODALIDADES].sort());
    }
  });
});
