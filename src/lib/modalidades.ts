import { obtenerEtiqueta } from './etiquetas';

/**
 * Las modalidades de juego, en un solo lugar.
 *
 * **Por qué existe este archivo.** Esta lista estaba escrita a mano en
 * once lugares —dos esquemas de zod para torneo, dos para equipo, tres
 * listas de filtros, dos de opciones de formulario, un tipo de
 * respuesta y el seed— más el `CHECK` de dos columnas en la base.
 * Agregar «Fútbol 6» significaba encontrar los once y no saltearse
 * ninguno, y saltearse uno no rompe nada visible: la opción aparece en
 * el formulario y la rechaza el servicio, o se puede crear el torneo y
 * después no aparece en el buscador. Un valor que existe a medias es
 * peor que uno que no existe.
 *
 * El orden es el de la lista que ve la persona, de menos a más
 * jugadores.
 */
export const MODALIDADES = ['f5', 'f6', 'f7', 'f8', 'f9', 'f11'] as const;

export type Modalidad = (typeof MODALIDADES)[number];

/**
 * Las mismas, con su etiqueta visible, para los `<select>`.
 *
 * El texto sale de `etiquetas.ts` y no se repite acá: es la fuente de
 * verdad de cómo se nombra cada valor, y dos listas paralelas se
 * terminan contradiciendo. Si falta una etiqueta, `obtenerEtiqueta`
 * avisa ahí mismo en vez de dejar pasar un `f6` crudo a la pantalla.
 */
export const OPCIONES_DE_MODALIDAD: ReadonlyArray<{ valor: Modalidad; etiqueta: string }> =
  MODALIDADES.map((valor) => ({
    valor,
    etiqueta: obtenerEtiqueta('torneo.modalidad', valor).etiqueta,
  }));
