import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { construirContexto } from '@/lib/contexto';
import { listarCiudadesCacheado } from '@/app/torneos/_datos';
import { conNombreProducto } from '@/lib/nombreProducto';
import { AvisoCuentaNoConfirmada } from '@/components/AvisoCuentaNoConfirmada';
import { estadoParaCrear } from '@/app/_puedeCrear';
import { FormularioCrearEquipo } from './FormularioCrearEquipo';
import styles from '../../ingresar/pagina.module.css';
import { CabeceraDeTarea } from '@/components/CabeceraDeTarea';

export const metadata: Metadata = { title: conNombreProducto('Crear equipo') };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * UC-10 — Crear equipo (`Invictos - D3 Equipos y Planteles.dc.html`). Pide sesión real.
 *
 * `?torneoId=` dice que se llegó desde "Inscribir a mi equipo": al
 * crear, vuelve a ese torneo (`05` 4.4, paso F). Sólo un id: nunca una
 * URL, para que el parámetro no sirva de redirección a otro sitio.
 */
export default async function PaginaCrearEquipo({
  searchParams,
}: {
  searchParams: Promise<{ torneoId?: string }>;
}) {
  const { torneoId } = await searchParams;
  const torneoParaInscribir = torneoId && UUID.test(torneoId) ? torneoId : null;

  const contexto = await construirContexto();
  if (!contexto.usuarioId) {
    redirect(
      torneoParaInscribir
        ? `/ingresar?accion=inscribir&torneoId=${torneoParaInscribir}`
        : '/ingresar',
    );
  }

  // Antes de cargar el formulario: completarlo entero para enterarse al
  // enviar de que la cuenta no está confirmada es trabajo tirado.
  const { cuentaConfirmada } = await estadoParaCrear(contexto);
  if (!cuentaConfirmada) {
    return (
      <main className={styles.pagina}>
        <CabeceraDeTarea volverA="/inicio" titulo="Crear equipo" />
        <AvisoCuentaNoConfirmada mensaje="Confirmá tu cuenta para crear un equipo — revisá tu correo o pedí que te reenviemos el enlace." />
      </main>
    );
  }

  const provincias = await listarCiudadesCacheado();

  return (
    <main className={styles.pagina}>
      <FormularioCrearEquipo provincias={provincias} torneoParaInscribir={torneoParaInscribir} />
    </main>
  );
}
