import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { construirContexto } from '@/lib/contexto';
import { obtenerMiPerfil } from '@/services/identidad/obtenerMiPerfil';
import { obtenerRolesEnEquipo } from '@/lib/permisos';
import { conNombreProducto } from '@/lib/nombreProducto';
import { FormularioInvitarIntegrante } from './FormularioInvitarIntegrante';
import styles from './pagina.module.css';
import { CabeceraDeTarea } from '@/components/CabeceraDeTarea';

export const metadata: Metadata = { title: conNombreProducto('Invitar integrante') };

/** UC-11 — Pantalla propia para invitar, separada de "Gestionar equipo" (mismo criterio que Solicitudes). */
export default async function PaginaInvitarIntegrante({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const contexto = await construirContexto();
  if (!contexto.usuarioId) redirect('/ingresar');

  const perfil = await obtenerMiPerfil(undefined, contexto);
  const roles = await obtenerRolesEnEquipo(perfil.id, id);
  // Cualquier integrante activo, igual que `gestionar_plantel` en el
  // servicio: el equipo se gestiona entre todos. La regla vieja —capitán
  // o delegado— quedó acá cuando se abrió el permiso, así que a la
  // jugadora le mostrábamos el botón y la pantalla la rebotaba a la
  // ficha. Reportado en vivo.
  if (roles.length === 0) redirect(`/equipo/${id}`);

  return (
    <main className={styles.pagina}>
      <CabeceraDeTarea volverA={`/equipo/${id}/gestionar`} titulo="Invitar integrante" />
      <FormularioInvitarIntegrante equipoId={id} />
    </main>
  );
}
