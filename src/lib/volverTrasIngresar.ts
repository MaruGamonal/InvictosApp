/**
 * Volver al lugar después de ingresar (`05` 4.1; checklist de validación
 * funcional, §7). Una pantalla que pide sesión manda a
 * `/ingresar?volverA=<su ruta>`, y al terminar el ingreso se vuelve ahí
 * en vez de caer en `/inicio`. El caso más caro era el enlace de una
 * invitación a un equipo abierto con la sesión vencida: terminaba en un
 * inicio que no muestra invitaciones.
 *
 * `volverA` llega por la URL, así que lo arma cualquiera: sólo se acepta
 * una ruta **interna** —empieza con una sola `/`, sin esquema, sin
 * `//` ni `/\` (que el navegador lee como otro sitio), sin caracteres de
 * control— y nunca `/ingresar` mismo.
 */

const LARGO_MAXIMO = 300;

export function destinoInternoSeguro(valor: string | null | undefined): string | null {
  if (!valor || valor.length > LARGO_MAXIMO) return null;
  if (!valor.startsWith('/')) return null;
  if (valor.startsWith('//') || valor.startsWith('/\\')) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(valor)) return null;
  if (valor === '/ingresar' || valor.startsWith('/ingresar?') || valor.startsWith('/ingresar/')) {
    return null;
  }
  return valor;
}

/** La ruta de ingreso que, al terminar, vuelve a `volverA`. */
export function rutaDeIngreso(volverA: string): string {
  return `/ingresar?volverA=${encodeURIComponent(volverA)}`;
}
