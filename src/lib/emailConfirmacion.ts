import { obtenerClienteAdmin } from '@/lib/supabase/admin';

const URL_DEL_SITIO = () => process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

/**
 * Manda el enlace que confirma la cuenta — mismo mecanismo que
 * `solicitarVerificacionBasica` (T3): un magic link de Supabase con
 * `shouldCreateUser: false`, distinguido por `data.accion` en vez de un
 * sistema de tokens propio. Deliberadamente no toca `email_confirm` de
 * Supabase Auth (eso ya quedó `true` al crear la cuenta, `06`, D-90,
 * para no arriesgar que el propio Supabase bloquee el inicio de
 * sesión): la confirmación que exige `verificarCuentaConfirmada` es
 * enteramente nuestra, en `usuario.email_confirmado`.
 *
 * Vive en `lib` (y no en `services/identidad`, donde nació) porque
 * `verificarCuentaConfirmada` —el propio gate, `lib/cuentaConfirmada.ts`—
 * necesita mandarlo al bloquear una acción, y `lib` no puede importar de
 * `services` (`boundaries/dependencies`). Lo siguen llamando
 * `registrar.ts` (al crear la cuenta) y `reenviarConfirmacion.ts` (el
 * botón "Reenviar enlace") además del propio gate — no es un `Servicio`
 * porque no valida nada por su cuenta: el rate-limit y el permiso de
 * quién puede pedirlo viven en cada llamador.
 */
export async function enviarEmailConfirmacion(email: string): Promise<void> {
  const supabase = obtenerClienteAdmin();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
      // La intención va en la URL de vuelta, no en `data`:
      // `signInWithOtp` solo aplica `data` cuando **crea** la cuenta, y
      // acá va con `shouldCreateUser: false` sobre una que ya existe, así
      // que nunca llegaba. La cuenta quedaba sin confirmar después de que
      // la persona confirmara.
      emailRedirectTo: `${URL_DEL_SITIO()}/acceso/confirmar`,
    },
  });
  if (error) throw error;
}

/**
 * Si el error es el límite de envíos de Supabase Auth: 429, o los
 * códigos y el texto con que lo anuncia ("For security purposes, you can
 * only request this after N seconds").
 *
 * Vive acá, al lado del único envío que puede chocarlo, y no dentro de
 * un servicio: lo necesitan los dos que mandan este correo —`registrar`
 * al crear la cuenta y `reenviarConfirmacion` al reintentarlo— y un
 * servicio importando un ayudante de otro servicio deja el criterio
 * escondido donde nadie lo busca.
 *
 * Distinguirlo importa porque separa dos cosas con arreglos opuestos:
 * el límite se resuelve esperando y no hay nada que reportar, mientras
 * que un remitente sin verificar o unas credenciales SMTP vencidas son
 * fallas que hay que ver. Dar todo por "esperá un minuto" esconde las
 * segundas.
 */
export function esLimiteDelProveedor(error: unknown): boolean {
  const e = error as { status?: unknown; code?: unknown; message?: unknown } | null;
  if (!e) return false;
  if (e.status === 429) return true;
  if (typeof e.code === 'string' && /rate_limit/.test(e.code)) return true;
  return typeof e.message === 'string' && /security purposes|rate limit/i.test(e.message);
}
