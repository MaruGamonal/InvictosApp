import type { Metadata } from 'next';
import Link from 'next/link';
import { conNombreProducto } from '@/lib/nombreProducto';
import { EstadoVacio } from '@/components/EstadoVacio';
import { Badge } from '@/components/Badge';
import { ESTADOS_QUE_ESPERAN_RESULTADO } from '@/lib/marcador';
import { obtenerGestionCacheada } from '../_datos';
import { cuandoYDonde, ordenarParaCargar } from './_formatoPartido';
import styles from './pagina.module.css';

export const metadata: Metadata = { title: conNombreProducto('Resultados del torneo') };

/**
 * UC-31 — Los partidos que esperan resultado y los ya cargados.
 *
 * Cada pendiente es una tarjeta que se toca entera y lleva a su propia
 * pantalla de carga. Antes cada tarjeta tenía el formulario completo
 * —marcador, figura, goleadores, "No se jugó"—, y con dos partidos ya
 * no entraban en la pantalla: el árbitro, en medio de la fecha, tenía
 * que buscar el suyo entre campos (reportado con captura).
 */
export default async function PaginaResultados({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const gestion = await obtenerGestionCacheada(id);

  const partidosSinJugar = gestion.partidos.filter((p) =>
    ESTADOS_QUE_ESPERAN_RESULTADO.has(p.estado),
  );
  const cargados = gestion.partidos.filter(
    (p) => p.estado === 'played' || p.estado === 'walkover' || p.estado === 'cancelled',
  );
  // Arriba de todo: es lo único de esta pantalla que está esperando a
  // alguien. Un resultado objetado no lo confirma el plazo ni el
  // equipo rival (`06`, D-60) — queda quieto hasta que se resuelva.
  const objetados = gestion.partidos.filter((p) => p.estadoResultado === 'disputed');

  if (gestion.partidos.length === 0) {
    return <EstadoVacio mensaje="Todavía no hay partidos generados en el fixture." />;
  }

  return (
    <div className={styles.pagina}>
      {objetados.length > 0 && (
        <div>
          <span className={styles.tituloSeccion}>Objetados</span>
          <div className={styles.lista}>
            {objetados.map((partido) => (
              <Link
                key={partido.id}
                href={`/torneo/${id}/partido/${partido.id}`}
                className={styles.filaObjetado}
              >
                <span className={styles.nombresCargado}>
                  <span className={styles.equipoCargado}>{partido.equipoLocalNombre}</span>
                  <span className={styles.marcadorCargado}>
                    {partido.golesLocal} – {partido.golesVisitante}
                  </span>
                  <span className={styles.equipoCargado}>{partido.equipoVisitanteNombre}</span>
                </span>
                {partido.objecionMotivo && (
                  <span className={styles.motivoObjecion}>{partido.objecionMotivo}</span>
                )}
              </Link>
            ))}
          </div>
        </div>
      )}

      {gestion.estado === 'in_progress' ? (
        <div>
          <span className={styles.tituloSeccion}>Pendientes</span>
          {partidosSinJugar.length === 0 ? (
            <EstadoVacio mensaje="No hay partidos sin resultado." />
          ) : (
            <div className={styles.lista}>
              {ordenarParaCargar(partidosSinJugar).map((partido) => (
                <Link
                  key={partido.id}
                  href={`/torneo/${id}/gestionar/resultados/${partido.id}`}
                  className={styles.tarjetaPendiente}
                >
                  <span className={styles.contextoPendiente}>{cuandoYDonde(partido)}</span>
                  <span className={styles.equiposPendiente}>
                    <span>{partido.equipoLocalNombre}</span>
                    <span className={styles.contraPendiente}>vs</span>
                    <span>{partido.equipoVisitanteNombre}</span>
                  </span>
                  <span className={styles.accionPendiente} aria-hidden>
                    Cargar ›
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className={styles.avisoEstado}>
          El torneo tiene que estar en curso para cargar resultados.
        </p>
      )}

      {cargados.length > 0 && (
        <div>
          <div className={styles.filaTituloSeccion}>
            <span className={styles.tituloSeccion}>Cargados</span>
            <Link href={`/torneo/${id}/tabla`} className={styles.enlaceTabla}>
              Ver tabla
            </Link>
          </div>
          <div className={styles.lista}>
            {cargados.map((partido) => (
              <div key={partido.id} className={styles.filaCargado}>
                <span className={styles.nombresCargado}>
                  <span className={styles.equipoCargado}>{partido.equipoLocalNombre}</span>
                  <span className={styles.marcadorCargado}>
                    {partido.golesLocal ?? '–'} – {partido.golesVisitante ?? '–'}
                  </span>
                  <span className={styles.equipoCargado}>{partido.equipoVisitanteNombre}</span>
                </span>
                {partido.estado !== 'played' && (
                  <Badge campo="partido.estado" valor={partido.estado} />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
