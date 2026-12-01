import { describe, expect, it } from 'vitest';
import { destinoInternoSeguro, rutaDeIngreso } from './volverTrasIngresar';

describe('destinoInternoSeguro', () => {
  it.each(['/equipo/abc/invitacion', '/torneo/x/gestionar', '/notificaciones?leidas=1'])(
    'acepta la ruta interna %s',
    (ruta) => expect(destinoInternoSeguro(ruta)).toBe(ruta),
  );

  it.each([
    ['vacío', ''],
    ['sin barra', 'equipo/abc'],
    ['otro sitio con //', '//sitio-malo.com'],
    ['otro sitio con /\\', '/\\sitio-malo.com'],
    ['con esquema', 'https://sitio-malo.com'],
    ['javascript:', 'javascript:alert(1)'],
    ['con salto de línea', '/equipo\n/x'],
    ['ingresar mismo', '/ingresar'],
    ['ingresar con parámetros', '/ingresar?volverA=/inicio'],
  ])('rechaza %s', (_caso, ruta) => expect(destinoInternoSeguro(ruta)).toBeNull());

  it('rechaza una ruta absurdamente larga', () => {
    expect(destinoInternoSeguro(`/${'a'.repeat(400)}`)).toBeNull();
  });
});

describe('rutaDeIngreso', () => {
  it('codifica el destino', () => {
    expect(rutaDeIngreso('/equipo/abc/invitacion')).toBe(
      '/ingresar?volverA=%2Fequipo%2Fabc%2Finvitacion',
    );
  });
});
