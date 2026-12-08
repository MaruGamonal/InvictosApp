'use client';

import { useDejarEquipo } from './useDejarEquipo';
import styles from './pagina.module.css';

export interface PanelDejarEquipoProps {
  equipoId: string;
  perfilId: string;
}

/**
 * Irse del equipo, al pie de la gestión y para cualquier integrante
 * menos el capitán (que primero pasa la capitanía).
 *
 * Es un botón con su texto, y no la × de la fila propia, porque esa ×
 * decía "Dejar el equipo" sólo en el `title`: la acción más definitiva
 * de la pantalla escondida detrás de un símbolo. Reportado en vivo.
 */
export function PanelDejarEquipo({ equipoId, perfilId }: PanelDejarEquipoProps) {
  const { dejarEquipo, enviando } = useDejarEquipo(equipoId, perfilId);

  return (
    <button
      type="button"
      className={styles.botonDejarEquipo}
      onClick={dejarEquipo}
      disabled={enviando}
    >
      {enviando ? 'Saliendo…' : 'Dejar equipo'}
    </button>
  );
}
