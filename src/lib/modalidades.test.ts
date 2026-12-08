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
});
