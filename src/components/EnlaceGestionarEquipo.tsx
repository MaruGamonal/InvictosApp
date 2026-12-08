'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import styles from './EnlaceGestionarEquipo.module.css';

export interface EnlaceGestionarEquipoProps {
  equipoId: string;
  /**
   * En vez del enlace de la cabecera, uno para completar un dato que falta
   * (sobre fondo claro, y sólo para quien gestiona): "el ranking necesita
   * ciudad y modalidad" no le servía de nada al capitán sin un camino a
   * cargarlas.
   */
  completar?: string;
}

/**
 * El enlace a `/equipo/[id]/gestionar` en la ficha pública. Esa página
 * está cacheada por evento y es igual para cualquier visitante (D-04b),
 * así que no puede saber si quien la mira tiene vínculo con el equipo:
 * nace oculto y se muestra recién si `GET /api/equipos/mi-rol` confirma,
 * con la sesión real, que hay algún rol activo.
 *
 * **Cualquier integrante gestiona**, con cualquier rol: el texto dejó
 * de depender de cuál. Hubo una versión que decía "Dejar equipo" a
 * quien no era capitana ni delegada, y era correcta entonces — del otro
 * lado no había nada más que hacer. Desde que el equipo se gestiona
 * entre todos, esa distinción dejaba a los jugadores con el permiso y
 * sin la puerta (reportado en vivo).
 */
export function EnlaceGestionarEquipo({ equipoId, completar }: EnlaceGestionarEquipoProps) {
  const [roles, setRoles] = useState<string[]>([]);

  useEffect(() => {
    let cancelado = false;
    fetch(`/api/equipos/mi-rol?equipoId=${equipoId}`)
      .then((respuesta) => (respuesta.ok ? respuesta.json() : null))
      .then((cuerpo) => {
        const recibidos = cuerpo?.data?.roles;
        if (!cancelado && Array.isArray(recibidos)) setRoles(recibidos);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [equipoId]);

  if (roles.length === 0) return null;

  if (completar) {
    return (
      <Link href={`/equipo/${equipoId}/gestionar`} className={styles.enlaceCompletar}>
        {completar}
      </Link>
    );
  }

  return (
    <Link href={`/equipo/${equipoId}/gestionar`} className={styles.enlace}>
      Gestionar equipo
    </Link>
  );
}
