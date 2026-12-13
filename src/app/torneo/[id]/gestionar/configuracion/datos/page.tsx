import type { Metadata } from 'next';
import { conNombreProducto } from '@/lib/nombreProducto';
import { exigirQueOrganice } from '../../_datos';
import { FormularioEditarTorneo } from '../../FormularioEditarTorneo';
import { nombreDeCiudadElegida } from '@/components/nombreDeCiudadElegida';
import { listarCiudadesCacheado } from '@/app/torneos/_datos';
import { CabeceraDeSeccion } from '../CabeceraDeSeccion';
import { SECCIONES_CONFIGURACION } from '../_secciones';
import styles from '../pagina.module.css';

export const metadata: Metadata = { title: conNombreProducto(SECCIONES_CONFIGURACION.datos) };

/** UC-16 — Lo que describe al torneo: nombre, sede, fechas, cupo y costos. */
export default async function PaginaDatos({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // El guard va acá y no sólo en el layout: en el App Router el
  // layout y la página se renderizan **en paralelo**, así que el
  // redirect del layout no llega a evitar que la página consulte. Lo
  // mostró la suite con sesión: un colaborador entrando por URL dejaba
  // un SIN_PERMISO en el log del servidor —el servicio hacía bien su
  // trabajo, pero el error viajaba a Sentry igual.
  const gestion = await exigirQueOrganice(id);
  const provincias = await listarCiudadesCacheado();

  return (
    <div className={styles.pagina}>
      <CabeceraDeSeccion torneoId={id} seccion="datos" />
      <FormularioEditarTorneo
        torneoId={id}
        ciudad={nombreDeCiudadElegida(provincias, gestion.ciudadId)}
        nombre={gestion.nombre}
        descripcion={gestion.descripcion}
        imagenUrl={gestion.imagenUrl}
        direccion={gestion.direccion}
        costoInscripcion={gestion.costoInscripcion}
        costoPlanilla={gestion.costoPlanilla}
        cupoEquipos={gestion.cupoEquipos}
        fechaInicioEstimada={gestion.fechaInicioEstimada}
        fechaFinEstimada={gestion.fechaFinEstimada}
      />
    </div>
  );
}
