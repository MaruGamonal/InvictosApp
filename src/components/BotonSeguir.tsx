'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatearCantidadSeguidores } from '@/lib/seguidores';
import styles from './BotonSeguir.module.css';

export interface BotonSeguirProps {
  tipoSeguido: 'tournament' | 'team';
  entidadId: string;
  /** Cantidad de seguidores al momento del render (server-side). Se ajusta localmente al seguir/dejar de seguir. */
  cantidadSeguidoresInicial?: number;
  /** false cuando la cantidad se muestra aparte (p. ej. debajo del nombre) — el botón sigue solo. */
  mostrarCantidad?: boolean;
  /** Se llama con la cantidad ya ajustada, para que quien la muestre aparte quede sincronizado. */
  onCambioCantidad?: (cantidad: number) => void;
  /**
   * Un equipo archivado ya no recibe seguidores ni pedidos para sumarse.
   * El botón queda a la vista pero sin acción: esconderlo dejaría la
   * pantalla sin explicar por qué no se puede.
   */
  deshabilitado?: boolean;
}

/**
 * Seguir/dejar de seguir (UC-42/UC-43) — "la acción de conversión de
 * menor compromiso del producto" (`02`, UC-42). La ficha es pública y
 * cacheada por evento (T21), la misma para cualquier visitante, así
 * que el HTML no puede nacer marcado "siguiendo" — pero apenas se
 * monta en el cliente, con la sesión real, pregunta a
 * `GET /api/seguir` si la persona que mira ya lo sigue y se corrige
 * sola. Sin esto, volver a una ficha que ya seguías mostraba "Seguir"
 * de nuevo — reportado en vivo.
 *
 * Sin sesión, `POST /api/seguir` responde `NO_AUTENTICADO` (401): D-04b
 * dice que la acción es visible para cualquiera pero la cuenta se pide
 * recién al usarla, así que ahí es donde manda a `/ingresar` — con el
 * torneo/equipo codificado en la URL, para que `/ingresar` reenganche
 * la acción al terminar (registrarse la sigue al toque vía
 * `accionesPendientes.ts`/`registrarEjecutorSeguir.ts`; ingresar la
 * repite del lado del cliente, ya con sesión) sin volver a tocar
 * "Seguir".
 */
export function BotonSeguir({
  tipoSeguido,
  entidadId,
  cantidadSeguidoresInicial = 0,
  mostrarCantidad = true,
  onCambioCantidad,
  deshabilitado = false,
}: BotonSeguirProps) {
  const router = useRouter();
  const [estado, setEstado] = useState<'inicial' | 'enviando' | 'siguiendo'>('inicial');
  const [cantidad, setCantidad] = useState(cantidadSeguidoresInicial);

  useEffect(() => {
    onCambioCantidad?.(cantidad);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cantidad]);

  function ajustarCantidad(delta: number) {
    setCantidad((actual) => Math.max(0, actual + delta));
  }

  useEffect(() => {
    let cancelado = false;
    fetch(`/api/seguir?tipoSeguido=${tipoSeguido}&entidadId=${entidadId}`)
      .then((respuesta) => (respuesta.ok ? respuesta.json() : null))
      .then((cuerpo) => {
        if (!cancelado && cuerpo?.data?.siguiendo) setEstado('siguiendo');
      })
      .catch(() => {
        // Si falla el chequeo, se queda en "inicial" — nunca peor que antes.
      });
    return () => {
      cancelado = true;
    };
  }, [tipoSeguido, entidadId]);

  async function alTocar() {
    if (estado === 'enviando') return;
    const siguiendo = estado === 'siguiendo';
    setEstado('enviando');

    try {
      const respuesta = await fetch(siguiendo ? '/api/dejar-de-seguir' : '/api/seguir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipoSeguido, entidadId }),
      });

      if (respuesta.status === 401) {
        router.push(`/ingresar?accion=seguir&tipoSeguido=${tipoSeguido}&entidadId=${entidadId}`);
        return;
      }
      if (!respuesta.ok) {
        setEstado(siguiendo ? 'siguiendo' : 'inicial');
        return;
      }
      setEstado(siguiendo ? 'inicial' : 'siguiendo');
      ajustarCantidad(siguiendo ? -1 : 1);
    } catch {
      setEstado(siguiendo ? 'siguiendo' : 'inicial');
    }
  }

  return (
    <div className={styles.envoltorio}>
      <button
        type="button"
        onClick={alTocar}
        disabled={estado === 'enviando' || deshabilitado}
        className={estado === 'siguiendo' ? styles.botonSiguiendo : styles.boton}
      >
        {estado === 'siguiendo' ? 'Siguiendo ✓' : 'Seguir'}
      </button>
      {mostrarCantidad && (
        <span className={styles.cantidad}>{formatearCantidadSeguidores(cantidad)}</span>
      )}
    </div>
  );
}
