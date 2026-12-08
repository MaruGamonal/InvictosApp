import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { conNombreProducto } from '@/lib/nombreProducto';
import { ESTADOS_QUE_ESPERAN_RESULTADO } from '@/lib/marcador';
import { obtenerGestionCacheada } from '../../_datos';
import { cuandoYDonde } from '../_formatoPartido';
import { CargaDeResultado } from './CargaDeResultado';
import styles from '../pagina.module.css';

export const metadata: Metadata = { title: conNombreProducto('Cargar resultado') };

/**
 * UC-31 — La carga de un partido, en su propia pantalla: el árbitro
 * elige su partido en la lista y acá carga el marcador en tres toques.
 */
export default async function PaginaCargarResultado({
  params,
}: {
  params: Promise<{ id: string; partidoId: string }>;
}) {
  const { id, partidoId } = await params;
  const gestion = await obtenerGestionCacheada(id);
  const partido = gestion.partidos.find((p) => p.id === partidoId);
  const listaDePartidos = `/torneo/${id}/gestionar/resultados`;

  // Ya cargado (o anulado, o de otro torneo): no hay nada que cargar
  // acá, y la lista dice en qué quedó.
  if (
    !partido ||
    gestion.estado !== 'in_progress' ||
    !ESTADOS_QUE_ESPERAN_RESULTADO.has(partido.estado)
  ) {
    redirect(listaDePartidos);
  }

  return (
    <div className={styles.pagina}>
      <div className={styles.cabeceraCarga}>
        {/* El `‹` del hero vuelve a la ficha pública: esta es la vuelta
            a la lista, para elegir otro partido. */}
        <Link href={listaDePartidos} className={styles.volverALista}>
          ‹ Partidos
        </Link>
        <h2 className={styles.tituloCarga}>Cargar resultado</h2>
        <span className={styles.contextoCarga}>{cuandoYDonde(partido)}</span>
      </div>
      <CargaDeResultado
        torneoId={id}
        partido={partido}
        elegiblesPorEquipo={{
          [partido.equipoLocalId]: gestion.elegiblesPorEquipo[partido.equipoLocalId] ?? [],
          [partido.equipoVisitanteId]: gestion.elegiblesPorEquipo[partido.equipoVisitanteId] ?? [],
        }}
      />
    </div>
  );
}
