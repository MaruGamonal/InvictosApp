/**
 * Registro de "acciones pendientes" que un registro (UC-01) puede
 * completar en el mismo movimiento — por ejemplo, seguir el torneo desde
 * el que se disparó el alta (`10`, 4.1; `02`, UC-01).
 *
 * Este módulo es el mecanismo genérico, no el catálogo de acciones: cada
 * dominio registra la suya cuando su servicio existe. Hoy hay una sola
 * registrada, `seguir`, en
 * `services/notificaciones/registrarEjecutorSeguir.ts`: con eso la ruta
 * "seguir sin cuenta → registrarse → ya sigue" queda completa.
 *
 * Las otras dos acciones que interrumpe la cuenta no pasan por acá, a
 * propósito: «Inscribir a mi equipo» y «Pedir sumarme» se retoman
 * **volviendo al lugar** (`/torneo/{id}?inscribir=1`,
 * `/equipo/{id}?sumarme=1`), donde la pantalla las completa a la vista.
 * Ver `app/ingresar/page.tsx`.
 */

export interface AccionPendiente {
  tipo: string;
  datos: Record<string, unknown>;
}

type Ejecutor = (datos: Record<string, unknown>, usuarioId: string) => Promise<void>;

const ejecutores = new Map<string, Ejecutor>();

export function registrarAccionPendiente(tipo: string, ejecutor: Ejecutor): void {
  ejecutores.set(tipo, ejecutor);
}

/**
 * Ejecuta la acción pendiente de un registro recién completado. Un tipo
 * sin ejecutor registrado es un error de programación (una pantalla
 * ofreciendo una acción que ningún dominio implementó todavía), no una
 * entrada de usuario inválida — por eso no se traduce a `DATOS_INVALIDOS`.
 */
export async function ejecutarAccionPendiente(
  accion: AccionPendiente,
  usuarioId: string,
): Promise<void> {
  const ejecutor = ejecutores.get(accion.tipo);
  if (!ejecutor) {
    throw new Error(`No hay una acción pendiente registrada para el tipo "${accion.tipo}"`);
  }
  await ejecutor(accion.datos, usuarioId);
}

/** Solo para tests: limpia el registro entre casos. */
export function reiniciarAccionesPendientes(): void {
  ejecutores.clear();
}
