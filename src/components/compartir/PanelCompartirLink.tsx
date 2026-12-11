'use client';

import { useAvisos } from '@/components/avisos/Avisos';
import styles from './PanelCompartirLink.module.css';

export interface PanelCompartirLinkProps {
  /** El link a compartir, entero (con `https://`). */
  url: string;
  /** El título que usa el panel nativo de compartir. */
  titulo: string;
  /**
   * El texto que acompaña al link, listo para pegar en un grupo:
   * "Abrimos inscripciones para … Inscribí a tu equipo acá:". El link va
   * después, solo.
   */
  mensaje: string;
}

/** El link sin `https://`: es lo que la gente reconoce y entra en un renglón. */
function sinProtocolo(url: string): string {
  return url.replace(/^https?:\/\//, '');
}

/**
 * El link de un torneo o de un equipo, a la vista y con las tres formas
 * de mandarlo: copiarlo, el panel nativo del teléfono y WhatsApp.
 *
 * **Por qué WhatsApp aparte.** Los torneos amateur se arman en grupos de
 * WhatsApp (`05`, paso H: compartir hacia afuera es la función social
 * real del producto). El panel nativo lo incluye, pero un toque menos y
 * el texto ya escrito es la diferencia entre que el link llegue al grupo
 * o se quede en la app.
 *
 * El link se ve entero —no sólo un botón— porque quien lo comparte
 * quiere saber qué está mandando, y a veces lo pega a mano en otro lado.
 */
export function PanelCompartirLink({ url, titulo, mensaje }: PanelCompartirLinkProps) {
  const avisos = useAvisos();
  const textoCompleto = `${mensaje} ${url}`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      avisos.exito('Link copiado.');
    } catch {
      avisos.error('No pudimos copiar el link. Mantené apretado el link para copiarlo.');
    }
  }

  async function compartir() {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: titulo, text: mensaje, url });
      } catch {
        // Cerró el panel nativo sin elegir: no es un error.
      }
      return;
    }
    // Sin panel nativo (una computadora): lo más parecido es copiarlo.
    await copiar();
  }

  return (
    <div className={styles.panel}>
      <div className={styles.filaLink}>
        <span className={styles.link}>{sinProtocolo(url)}</span>
        <button type="button" className={styles.botonCopiar} onClick={copiar}>
          Copiar
        </button>
      </div>
      <div className={styles.botones}>
        <button type="button" className={styles.botonCompartir} onClick={compartir}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" />
            <path d="m16 6-4-4-4 4" />
            <path d="M12 2v13" />
          </svg>
          Compartir
        </button>
        <a
          className={styles.botonWhatsapp}
          href={`https://wa.me/?text=${encodeURIComponent(textoCompleto)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z" />
          </svg>
          WhatsApp
        </a>
      </div>
    </div>
  );
}
