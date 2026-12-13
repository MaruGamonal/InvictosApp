import Link from 'next/link';
import { CATALOGO_DE_HITOS, type IconoDeHito, type TipoDeHito } from '@/lib/hitos';
import { ZONA_HORARIA } from '@/lib/zonaHoraria';
import styles from './Insignias.module.css';

export interface InsigniaDeHito {
  id: string;
  tipo: TipoDeHito;
  fecha: string;
  partidoId: string | null;
  torneoId: string | null;
  torneoNombre: string | null;
}

const FORMATO_FECHA = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: ZONA_HORARIA,
});

/** "10 may 2026": corto, sin los "de" que suma el formato de es-AR. */
function formatearFecha(iso: string): string {
  const partes = FORMATO_FECHA.formatToParts(new Date(iso));
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${valor('day')} ${valor('month').replace('.', '')} ${valor('year')}`;
}

function Icono({ icono }: { icono: IconoDeHito }) {
  const comun = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (icono) {
    case 'pelota':
      return (
        <svg {...comun}>
          <circle cx="12" cy="12" r="9" />
          <path d="m12 7.5 3.4 2.5-1.3 4h-4.2l-1.3-4Z" />
          <path d="M12 3v4.5M20.6 9.2 15.4 10M17.3 19.3 14.1 14M6.7 19.3 9.9 14M3.4 9.2 8.6 10" />
        </svg>
      );
    case 'estrella':
      return (
        <svg {...comun}>
          <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9Z" />
        </svg>
      );
    case 'copa':
      return (
        <svg {...comun}>
          <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
          <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4" />
        </svg>
      );
    case 'cancha':
      return (
        <svg {...comun}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M12 5v14" />
          <circle cx="12" cy="12" r="2.5" />
        </svg>
      );
  }
}

function enlaceDe(h: InsigniaDeHito): string | null {
  if (h.partidoId && h.torneoId) return `/torneo/${h.torneoId}/partido/${h.partidoId}`;
  if (h.torneoId) return `/torneo/${h.torneoId}`;
  return null;
}

/**
 * Las insignias de un jugador o un equipo (M3, M4): cada una con su
 * nombre, la fecha y el torneo que la dio, y tocarla lleva al partido o
 * al torneo. Las que se repiten —un hat-trick, un campeonato— van en
 * una sola, con cuántas veces y la más reciente.
 *
 * Solo se muestran las que existen: no hay casilleros vacíos de lo que
 * falta conseguir.
 */
export function Insignias({ hitos }: { hitos: InsigniaDeHito[] }) {
  const porTipo = new Map<TipoDeHito, InsigniaDeHito[]>();
  for (const h of hitos) porTipo.set(h.tipo, [...(porTipo.get(h.tipo) ?? []), h]);
  // `hitos` viene del más nuevo al más viejo: el primero de cada tipo es
  // el más reciente, y el orden de la grilla sigue esa misma regla.
  const grupos = [...porTipo.values()];

  return (
    <ul className={styles.grilla}>
      {grupos.map((grupo) => {
        const ultimo = grupo[0]!;
        const def = CATALOGO_DE_HITOS[ultimo.tipo];
        const enlace = enlaceDe(ultimo);
        const contenido = (
          <>
            <span
              className={def.icono === 'copa' ? styles.iconoDestacado : styles.icono}
              aria-hidden
            >
              <Icono icono={def.icono} />
            </span>
            <span className={styles.texto}>
              <span className={styles.nombre}>
                {def.nombre}
                {grupo.length > 1 && <span className={styles.veces}> ×{grupo.length}</span>}
              </span>
              <span className={styles.detalle}>{formatearFecha(ultimo.fecha)}</span>
              {ultimo.torneoNombre && <span className={styles.torneo}>{ultimo.torneoNombre}</span>}
            </span>
          </>
        );
        return (
          <li key={ultimo.tipo}>
            {enlace ? (
              <Link href={enlace} className={styles.insignia}>
                {contenido}
              </Link>
            ) : (
              <div className={styles.insignia}>{contenido}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
