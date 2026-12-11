import type { ReactNode } from 'react';
import styles from './PantallaDeFestejo.module.css';

export interface PantallaDeFestejoProps {
  /** "¡Tu torneo está publicado!" */
  titulo: string;
  /** El nombre de lo que se acaba de crear, grande. */
  nombre: string;
  /** Lo que va arriba del nombre: un escudo, por ejemplo. */
  insignia?: ReactNode;
  /** La línea que sigue: qué hacer ahora. */
  texto: string;
  /** El modo de quien llega: organizador (torneo) o jugador (equipo). */
  modo: 'organizador' | 'jugador';
  children: ReactNode;
}

/**
 * El final de un recorrido largo —crear un torneo, crear un equipo—:
 * un momento de festejo y, enseguida, lo que hay que hacer para que lo
 * creado sirva, que es compartirlo.
 *
 * La cabecera es la banda del modo de quien llega (organizador para un
 * torneo, jugador para un equipo), como en el resto de las pantallas. El tilde entra con una
 * animación corta, que no está si el teléfono pide menos movimiento.
 */
export function PantallaDeFestejo({
  titulo,
  nombre,
  insignia,
  texto,
  modo,
  children,
}: PantallaDeFestejoProps) {
  return (
    <main className={styles.pagina}>
      <section
        className={`${styles.cabecera} ${modo === 'organizador' ? styles.cabeceraOrganizador : styles.cabeceraJugador}`}
      >
        <span className={styles.tilde} aria-hidden>
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m5 13 4.5 4.5L19 7" />
          </svg>
        </span>
        <h1 className={styles.titulo}>{titulo}</h1>
        {insignia}
        <p className={`${styles.nombre} fuente-display`}>{nombre}</p>
      </section>
      <div className={styles.cuerpo}>
        <p className={styles.texto}>{texto}</p>
        {children}
      </div>
    </main>
  );
}
