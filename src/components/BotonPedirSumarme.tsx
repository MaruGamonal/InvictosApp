'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAvisos } from './avisos/Avisos';
import styles from './BotonSeguir.module.css';

export interface BotonPedirSumarmeProps {
  equipoId: string;
  /**
   * Un equipo archivado ya no recibe pedidos para sumarse. El botón
   * queda a la vista pero sin acción: esconderlo dejaría la pantalla sin
   * explicar por qué no se puede.
   */
  deshabilitado?: boolean;
}

/**
 * "Sumarme al equipo" (UC-53) — el camino inverso a que te inviten.
 * Siempre con rol `player` (D-85).
 *
 * **Sumarse es inmediato.** Ya no espera que el capitán autorice: al
 * volver, la persona es parte del plantel y el botón desaparece, igual
 * que para cualquier integrante. El capitán recibe el aviso y puede
 * sacarla si no corresponde.
 *
 * El camino de "solicitud enviada / retirar" sigue acá para las
 * solicitudes que quedaron sin responder de antes del cambio: esas
 * filas existen y la persona tiene que poder retirarlas. Para una
 * solicitud nueva ya no hay forma de llegar a ese estado.
 *
 * El archivo conserva el nombre viejo para no chocar con otros cambios
 * en curso sobre la ficha del equipo; lo que describe hoy es el de
 * arriba.
 *
 * La ficha es pública y cacheada por evento (D-04b): nace visible para
 * cualquiera, con la sesión real recién se sabe si quien mira ya tiene
 * algún vínculo con el equipo — reportado en vivo: quien ya es parte
 * del plantel (jugadora, delegada, capitana) seguía viendo el botón.
 * Se consulta `GET /api/equipos/mi-rol` al montarse y, si ya hay algún
 * rol, el botón desaparece — `solicitarIngreso` igual lo rechazaría,
 * pero no hace falta ofrecerlo para que lo descubra recién al tocarlo.
 *
 * **Y si hay una solicitud pendiente, ofrece retirarla.** El pedido
 * sobrevivía a la recarga pero la pantalla no: volvía a mostrar "Pedir
 * sumarme" como si no se hubiera pedido nada, y no había forma de
 * echarse atrás. `retirarSolicitudIngreso` existía desde T19, con su
 * ruta, y no lo llamaba ninguna pantalla.
 */
type Estado =
  | { paso: 'inicial' }
  | { paso: 'enviando' }
  | { paso: 'enviado' }
  | { paso: 'retirando' }
  | { paso: 'ya-soy-miembro' }
  | { paso: 'error'; mensaje: string };

export function BotonPedirSumarme({ equipoId, deshabilitado = false }: BotonPedirSumarmeProps) {
  const router = useRouter();
  const avisos = useAvisos();
  const [estado, setEstado] = useState<Estado>({ paso: 'inicial' });

  useEffect(() => {
    let cancelado = false;
    // `?sumarme=1` lo pone `/ingresar` al volver: la persona tocó
    // «Pedir sumarme» sin sesión, se le pidió la cuenta, y acá se
    // **completa** el pedido (`05` 4.1: cuando el registro interrumpe una
    // acción, la completa al terminar). Antes volvía a `/inicio` sin el
    // equipo ni el pedido. Se saca de la URL para que recargar no lo
    // repita, y sólo se envía si todavía no es parte ni lo pidió.
    let retomarPedido = false;
    if (typeof window !== 'undefined') {
      const parametros = new URLSearchParams(window.location.search);
      retomarPedido = parametros.get('sumarme') === '1';
      if (retomarPedido) {
        parametros.delete('sumarme');
        const consulta = parametros.toString();
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${consulta ? `?${consulta}` : ''}`,
        );
      }
    }
    fetch(`/api/equipos/mi-rol?equipoId=${equipoId}`)
      .then((respuesta) => (respuesta.ok ? respuesta.json() : null))
      .then((cuerpo) => {
        if (cancelado) return;
        if ((cuerpo?.data?.roles?.length ?? 0) > 0) {
          setEstado({ paso: 'ya-soy-miembro' });
        } else if (cuerpo?.data?.solicitudPendiente) {
          setEstado({ paso: 'enviado' });
        } else if (retomarPedido && !deshabilitado) {
          void alTocar();
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
    // Corre una vez por equipo: `alTocar` se redefine en cada render sin
    // cambiar de comportamiento, y `deshabilitado` sólo importa en el
    // momento de retomar el pedido. Con ellos como dependencias, el
    // `?sumarme=1` ya consumido no se repetiría, pero la consulta de rol sí.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipoId]);

  async function alTocar() {
    if (estado.paso !== 'inicial' && estado.paso !== 'error') return;
    setEstado({ paso: 'enviando' });

    try {
      const respuesta = await fetch('/api/solicitar-ingreso', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ equipoId }),
      });
      const cuerpo = await respuesta.json().catch(() => null);

      if (respuesta.status === 401) {
        router.push(`/ingresar?accion=sumarme&equipoId=${equipoId}`);
        return;
      }
      if (!respuesta.ok) {
        if (cuerpo?.error?.codigo === 'CUENTA_NO_CONFIRMADA') {
          // Por aviso y no reemplazando el botón: la ficha del equipo
          // queda exactamente como estaba, con «Sumarme al equipo» a la
          // vista para volver a intentarlo después de confirmar.
          setEstado({ paso: 'inicial' });
          avisos.cuentaNoConfirmada();
          return;
        }
        setEstado({
          paso: 'error',
          mensaje:
            cuerpo?.error?.detalle?.[0]?.problema ??
            cuerpo?.error?.mensaje ??
            'No pudimos sumarte. Probá de nuevo.',
        });
        return;
      }
      // Ya es parte del plantel: el botón se va y la ficha se recarga
      // para mostrarla en la lista.
      setEstado({ paso: 'ya-soy-miembro' });
      router.refresh();
    } catch {
      setEstado({ paso: 'error', mensaje: 'No pudimos conectar. Probá de nuevo.' });
    }
  }

  async function retirar() {
    if (estado.paso !== 'enviado') return;
    setEstado({ paso: 'retirando' });
    try {
      const respuesta = await fetch('/api/equipos/retirar-solicitud', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ equipoId }),
      });
      if (!respuesta.ok) {
        const cuerpo = await respuesta.json().catch(() => null);
        setEstado({
          paso: 'error',
          mensaje: cuerpo?.error?.mensaje ?? 'No pudimos retirar la solicitud. Probá de nuevo.',
        });
        return;
      }
      // Vuelve al principio: se puede pedir de nuevo.
      setEstado({ paso: 'inicial' });
      router.refresh();
    } catch {
      setEstado({ paso: 'error', mensaje: 'No pudimos conectar. Probá de nuevo.' });
    }
  }

  if (estado.paso === 'ya-soy-miembro') return null;

  const esperando = estado.paso === 'enviado' || estado.paso === 'retirando';

  // `grupoEnFila` no arma caja propia (`display: contents`): el botón
  // queda en la misma fila que "Seguir" y "Compartir", y el aviso y
  // "Retirar" bajan a renglones propios, centrados. Antes el botón y el
  // aviso iban juntos en un grupo que no entraba en la fila: quedaban
  // tres renglones desalineados (reportado con captura).
  return (
    <div className={styles.grupoEnFila}>
      {esperando ? (
        // Sólo para una solicitud vieja, de cuando hacía falta que el
        // capitán respondiera. Lo que se ve es el estado, como
        // "Siguiendo ✓"; retirar es deshacer, y era el botón relleno de
        // acento: el más llamativo de la pantalla.
        <span className={styles.estadoPedido} role="status">
          {estado.paso === 'retirando' ? 'Retirando…' : 'Solicitud enviada ✓'}
        </span>
      ) : (
        <button
          type="button"
          onClick={alTocar}
          disabled={estado.paso === 'enviando' || deshabilitado}
          className={styles.botonActivo}
        >
          {estado.paso === 'enviando' ? 'Sumándote…' : 'Sumarme al equipo'}
        </button>
      )}
      {estado.paso === 'enviado' && (
        <>
          <span className={styles.mensajeEspera}>Ya pediste sumarte: falta que te respondan.</span>
          <button type="button" className={styles.enlaceRetirar} onClick={retirar}>
            Retirar la solicitud
          </button>
        </>
      )}
      {estado.paso === 'error' && <span className={styles.mensajeError}>{estado.mensaje}</span>}
    </div>
  );
}
