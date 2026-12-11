import type { CaminoAlScore as Camino } from '@/lib/rachaYCaminoAlScore';
import styles from './caminoAlScore.module.css';

/**
 * Camino al score (M5): cuánto le falta al equipo para tener score
 * (`06`, D-61). Muestra el avance, no un número que lo compare con
 * otros: el texto dice todo y las barras lo repiten para el ojo.
 */
export function CaminoAlScore({ camino }: { camino: Camino }) {
  const filas = [
    {
      clave: 'partidos',
      texto: 'partidos confirmados',
      actual: camino.partidos,
      meta: camino.partidosNecesarios,
    },
    { clave: 'torneos', texto: 'torneos', actual: camino.torneos, meta: camino.torneosNecesarios },
  ];
  return (
    <div className={styles.camino}>
      <p className={styles.explicacion}>
        El score aparece con {camino.partidosNecesarios} partidos confirmados y{' '}
        {camino.torneosNecesarios} torneos en los últimos dos años.
      </p>
      <ul className={styles.lista}>
        {filas.map((f) => {
          const completo = f.actual >= f.meta;
          const porcentaje = Math.min(100, Math.round((f.actual / f.meta) * 100));
          return (
            <li key={f.clave} className={styles.fila}>
              <span className={styles.texto}>
                <strong>{Math.min(f.actual, f.meta)}</strong> de {f.meta} {f.texto}
                {completo && <span className={styles.listo}> · listo</span>}
              </span>
              <span className={styles.barra} aria-hidden>
                <span className={styles.relleno} style={{ width: `${porcentaje}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
