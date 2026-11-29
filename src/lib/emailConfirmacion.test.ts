import { describe, expect, it } from 'vitest';
import { esLimiteDelProveedor } from './emailConfirmacion';

/**
 * El mismo rechazo llega con formas distintas según la versión del
 * cliente de Supabase, así que se reconoce por tres señales y con una
 * alcanza. Lo que no puede pasar es que un fallo real —credenciales,
 * remitente sin verificar, el proveedor caído— se confunda con esto:
 * ahí hay algo que arreglar, y tratarlo como "esperá un minuto" lo
 * esconde.
 */
describe('esLimiteDelProveedor', () => {
  it.each([
    ['por el status 429', { status: 429, message: 'Too Many Requests' }],
    ['por el código', { code: 'over_email_send_rate_limit', message: 'rechazado' }],
    [
      'por el texto de Supabase',
      { message: 'For security purposes, you can only request this after 48 seconds' },
    ],
    ['por el texto genérico de límite', { message: 'Email rate limit exceeded' }],
  ])('lo reconoce %s', (_caso, error) => {
    expect(esLimiteDelProveedor(error)).toBe(true);
  });

  it.each([
    ['un remitente sin verificar', { status: 403, message: 'Sender address not verified' }],
    ['credenciales SMTP malas', { status: 535, message: 'Authentication failed' }],
    ['el proveedor caído', { status: 503, message: 'Service unavailable' }],
    ['un Error pelado', new Error('boom')],
    ['null', null],
    ['undefined', undefined],
    ['un string', 'rate limit'],
  ])('no confunde %s con el límite', (_caso, error) => {
    expect(esLimiteDelProveedor(error)).toBe(false);
  });
});
