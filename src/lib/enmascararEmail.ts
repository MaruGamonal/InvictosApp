/**
 * Tapa un correo para mostrarlo a alguien que no lo conoce.
 *
 * Lo usa el buscador de personas al invitar administradores: sin ningún
 * dato de contacto, dos homónimos son indistinguibles y elegir mal
 * significa darle a un desconocido el control de una organización; con
 * el correo entero, cualquier titular podría ir tecleando apellidos y
 * juntar direcciones ajenas. El principio y el dominio son lo que uno
 * recuerda de un correo propio, y no alcanzan para escribírselo a nadie.
 *
 * **La parte tapada es de largo fijo.** Si los puntos acompañaran el
 * largo real, el dibujo diría cuántas letras faltan — y con el
 * principio, el dominio y el largo, muchas direcciones se adivinan de
 * una.
 *
 * **Lo visible nunca pasa de la mitad.** `ana@gmail.com` muestra una
 * sola letra, y una parte local de un solo carácter no muestra
 * ninguna: con cuatro fijas, un correo corto quedaría entero a la
 * vista, que es justo lo que esto evita.
 */
const TAPADO = '•••••';
const VISIBLE_MAXIMO = 4;

export function enmascararEmail(email: string): string {
  const arroba = email.lastIndexOf('@');
  // Sin arroba no es un correo: no hay parte local que tapar, y
  // devolverlo tal cual mostraría entero algo que no sabemos qué es.
  if (arroba <= 0) return TAPADO;

  const local = email.slice(0, arroba);
  const dominio = email.slice(arroba);
  const visibles = Math.min(VISIBLE_MAXIMO, Math.floor(local.length / 2));
  return `${local.slice(0, visibles)}${TAPADO}${dominio}`;
}
