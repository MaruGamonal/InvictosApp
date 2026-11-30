'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './layout.module.css';

/**
 * Las secciones de la ficha pública, con la actual marcada.
 *
 * Antes eran cinco enlaces iguales en las cinco pantallas: quien llegaba
 * por un link no sabía si estaba en la tabla o en el fixture hasta leer
 * el contenido, y el lector de pantalla tampoco lo anunciaba. Es la
 * pantalla que más se comparte. La gestión del torneo ya lo hacía
 * (`PestanasGestion`).
 */
export function PestanasTorneo({
  torneoId,
  conReglamento,
}: {
  torneoId: string;
  conReglamento: boolean;
}) {
  const ruta = usePathname();
  const base = `/torneo/${torneoId}`;
  const pestanas = [
    { href: base, etiqueta: 'Ficha' },
    { href: `${base}/fixture`, etiqueta: 'Fixture' },
    { href: `${base}/tabla`, etiqueta: 'Tabla' },
    { href: `${base}/estadisticas`, etiqueta: 'Estadísticas' },
    ...(conReglamento ? [{ href: `${base}/reglamento`, etiqueta: 'Reglamento' }] : []),
  ];

  return (
    <nav className={styles.nav} aria-label="Secciones del torneo">
      {pestanas.map((pestana) => {
        const activa = ruta === pestana.href;
        return (
          <Link
            key={pestana.href}
            href={pestana.href}
            className={activa ? styles.pestanaActiva : undefined}
            aria-current={activa ? 'page' : undefined}
          >
            {pestana.etiqueta}
          </Link>
        );
      })}
    </nav>
  );
}
