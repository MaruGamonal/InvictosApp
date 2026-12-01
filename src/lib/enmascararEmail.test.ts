import { describe, expect, it } from 'vitest';
import { enmascararEmail } from './enmascararEmail';

describe('enmascararEmail', () => {
  it.each([
    ['lu08martinez@gmail.com', 'lu08•••••@gmail.com'],
    ['diego@hotmail.com', 'di•••••@hotmail.com'],
    ['ana@gmail.com', 'a•••••@gmail.com'],
  ])('%s → %s', (entrada, esperado) => {
    expect(enmascararEmail(entrada)).toBe(esperado);
  });

  /**
   * Lo visible nunca puede llegar a ser el correo entero: ahí taparlo
   * no estaría haciendo nada.
   */
  it.each(['a@b.com', 'ab@b.com', 'abc@b.com', 'abcd@b.com', 'abcde@b.com'])(
    'nunca muestra la parte local completa (%s)',
    (email) => {
      const local = email.slice(0, email.indexOf('@'));
      const visible = enmascararEmail(email).split('•')[0]!;
      expect(visible.length).toBeLessThan(local.length);
    },
  );

  /**
   * Si los puntos siguieran el largo real, el dibujo diría cuántas
   * letras faltan.
   */
  it('la parte tapada no revela el largo', () => {
    const corto = enmascararEmail('abcdef@x.com');
    const largo = enmascararEmail('abcdefghijklmnopqrst@x.com');
    const puntos = (s: string) => (s.match(/•/g) ?? []).length;
    expect(puntos(corto)).toBe(puntos(largo));
  });

  it('lo que no es un correo no se muestra', () => {
    expect(enmascararEmail('sin-arroba')).toBe('•••••');
    expect(enmascararEmail('@solo-dominio.com')).toBe('•••••');
  });
});
