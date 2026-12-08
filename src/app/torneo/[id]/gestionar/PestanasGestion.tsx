'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import type { PendientesPorPestana } from './_pendientes';
import styles from './layout.module.css';

const PESTANAS = [
  { segmento: 'resumen', etiqueta: 'Resumen' },
  { segmento: 'equipos', etiqueta: 'Equipos' },
  { segmento: 'fixture', etiqueta: 'Fixture' },
  { segmento: 'resultados', etiqueta: 'Resultados' },
  { segmento: 'configuracion', etiqueta: 'Config.' },
] as const;

/**
 * Las dos que le tocan a un Colaborador: sus permisos son fijos
 * (`06`, D-32) y cubren la operación de la fecha —cargar resultados y
 * eventos, programar partidos, registrar no disputados—, no las
 * condiciones bajo las que se compite. En Fixture ve sólo la parte de
 * programar; la de generar es del organizador.
 */
const PESTANAS_DE_COLABORADOR = new Set(['fixture', 'resultados']);

/**
 * Navegación entre las cinco secciones de gestión (reemplaza la
 * pantalla única y larga que era `/gestionar`, diseño aprobado
 * "Navegación Unificada"). Cliente porque necesita saber cuál pestaña
 * está activa — `usePathname()` en vez de recibir `activo` por prop
 * evita repetirlo en cada una de las cinco páginas.
 *
 * **El contador es la señal de estado persistente.** El Resumen dice en
 * detalle qué está trabado, pero alguien parado en Fixture no tiene por
 * qué volver al Resumen para enterarse de que hay tres equipos
 * esperando respuesta. El número va en la pestaña: se ve desde las
 * cinco, no ocupa una línea propia —en un teléfono eso serían cinco
 * pantallas con una franja menos de contenido— y señala exactamente
 * adónde ir.
 */
export function PestanasGestion({
  torneoId,
  pendientes,
  rolEnTorneo,
}: {
  torneoId: string;
  pendientes: PendientesPorPestana;
  rolEnTorneo: 'organizacion' | 'colaborador';
}) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const [hayMas, setHayMas] = useState({ izquierda: false, derecha: false });

  // Qué queda fuera de vista, para el degradé del borde: sin él, con
  // "Config." activa a 360px, "Resumen" quedaba escondida a la
  // izquierda sin nada que dijera que había más (revisión de diseño).
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const medir = () => {
      const izquierda = nav.scrollLeft > 1;
      const derecha = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1;
      setHayMas((antes) =>
        antes.izquierda === izquierda && antes.derecha === derecha ? antes : { izquierda, derecha },
      );
    };
    medir();
    nav.addEventListener('scroll', medir, { passive: true });
    window.addEventListener('resize', medir);
    return () => {
      nav.removeEventListener('scroll', medir);
      window.removeEventListener('resize', medir);
    };
  }, []);

  // La barra se desplaza de costado: a 360px no entran las cinco
  // pestañas, y la activa podía quedar cortada contra el borde
  // ("Resultado…"), justo la que dice dónde está la persona. Se lleva a
  // la vista moviendo sólo la barra, sin mover la página, con margen
  // para que no caiga en el degradé del borde.
  useEffect(() => {
    const nav = navRef.current;
    const activa = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !activa) return;
    const caja = nav.getBoundingClientRect();
    const pestana = activa.getBoundingClientRect();
    if (pestana.right > caja.right) nav.scrollLeft += pestana.right - caja.right + 40;
    else if (pestana.left < caja.left) nav.scrollLeft -= caja.left - pestana.left + 40;
    nav.dispatchEvent(new Event('scroll'));
  }, [pathname]);

  const visibles =
    rolEnTorneo === 'organizacion'
      ? PESTANAS
      : PESTANAS.filter((p) => PESTANAS_DE_COLABORADOR.has(p.segmento));

  return (
    <nav
      ref={navRef}
      className={[
        styles.nav,
        hayMas.izquierda && styles.navMasIzquierda,
        hayMas.derecha && styles.navMasDerecha,
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label="Secciones de gestión"
    >
      {visibles.map((pestana) => {
        const href = `/torneo/${torneoId}/gestionar/${pestana.segmento}`;
        // `startsWith` y no `===`: Configuración tiene una pantalla por
        // sección (`configuracion/formato`, …) y la pestaña tiene que
        // seguir marcada adentro de cualquiera de ellas.
        const activa = pathname === href || pathname.startsWith(`${href}/`);
        const cuantos =
          pestana.segmento === 'equipos' ||
          pestana.segmento === 'fixture' ||
          pestana.segmento === 'resultados'
            ? pendientes[pestana.segmento]
            : 0;
        return (
          <Link
            key={pestana.segmento}
            href={href}
            className={activa ? styles.pestanaActiva : styles.pestana}
            aria-current={activa ? 'page' : undefined}
          >
            {pestana.etiqueta}
            {cuantos > 0 && (
              <span className={styles.contadorPestana}>
                {cuantos}
                {/* El número solo no dice de qué es: un lector de
                    pantalla anunciaría "Equipos 3". */}
                <span className={styles.srOnly}>
                  {` ${cuantos === 1 ? 'pendiente' : 'pendientes'}`}
                </span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
