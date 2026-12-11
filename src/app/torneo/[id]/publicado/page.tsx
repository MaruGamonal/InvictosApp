import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { construirContexto } from '@/lib/contexto';
import { esErrorDeAplicacion } from '@/lib/errores';
import { conNombreProducto } from '@/lib/nombreProducto';
import { obtenerResumenParaPublicar } from '@/services/torneos/obtenerResumenParaPublicar';
import { BotonVerificarOrganizacion } from '@/components/BotonVerificarOrganizacion';
import { PanelCompartirLink } from '@/components/compartir/PanelCompartirLink';
import { PantallaDeFestejo } from '@/components/compartir/PantallaDeFestejo';
import festejo from '@/components/compartir/PantallaDeFestejo.module.css';

export const metadata: Metadata = { title: conNombreProducto('Torneo publicado') };

/**
 * Adonde lleva "Publicar torneo" (etapa 1 de la propuesta de
 * gamificación y compartir). Antes publicar llevaba directo a la
 * gestión, y nada decía "ya está, ahora difundilo" — justo cuando el
 * torneo necesita equipos, y los equipos llegan por un link pegado en un
 * grupo (`05`, paso H; `05`, sección 5: "un torneo sin inscripciones →
 * sugerir cómo difundirlo").
 *
 * Si la organización no está verificada, el torneo no aparece en las
 * búsquedas (`06`, D-51): se dice acá, donde compartir el link es
 * justamente la manera de que lo encuentren, y se ofrece verificar.
 *
 * Volver a esta pantalla después funciona igual: es la del link del
 * torneo, no un paso que se consume.
 */
export default async function PaginaTorneoPublicado({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const contexto = await construirContexto();
  if (!contexto.usuarioId) redirect('/ingresar');

  let resumen;
  try {
    resumen = await obtenerResumenParaPublicar({ torneoId: id }, contexto);
  } catch (error) {
    if (esErrorDeAplicacion(error) && error.codigo === 'SIN_PERMISO') redirect(`/torneo/${id}`);
    throw error;
  }
  if (resumen.torneoEstado === 'draft') redirect(`/torneo/${id}/crear/publicar`);

  const urlDelSitio = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const url = `${urlDelSitio}/torneo/${id}`;
  const inscripcionAbierta = resumen.torneoEstado === 'registration_open';

  return (
    <PantallaDeFestejo
      modo="organizador"
      titulo="¡Tu torneo está publicado!"
      nombre={resumen.torneoNombre}
      texto={
        inscripcionAbierta
          ? 'La inscripción está abierta. Mandá el link a los grupos para que se anoten los equipos.'
          : 'Mandá el link para que sigan el fixture, la tabla y los resultados.'
      }
    >
      <PanelCompartirLink
        url={url}
        titulo={resumen.torneoNombre}
        mensaje={
          inscripcionAbierta
            ? `Abrimos la inscripción para ${resumen.torneoNombre} (${resumen.ciudadNombre}). Inscribí a tu equipo acá:`
            : `Seguí ${resumen.torneoNombre}: fixture, tabla y resultados acá:`
        }
      />

      {!resumen.organizacionVerificada && (
        <div className={festejo.aviso}>
          <p>
            <strong>Todavía no aparece en las búsquedas:</strong> por ahora llega quien tenga el
            link. Para que lo encuentren buscando, verificá tu organización.
          </p>
          <BotonVerificarOrganizacion
            organizacionId={resumen.organizacionId}
            soyTitular={resumen.soyTitular}
            variante="secundaria"
          />
        </div>
      )}

      <figure className={festejo.vistaPrevia}>
        {/* eslint-disable-next-line @next/next/no-img-element -- la imagen generada de la ficha, tal cual la levanta WhatsApp */}
        <img src={`/torneo/${id}/publicado/vista-previa`} alt="" width={1200} height={630} />
        <figcaption>Así se ve el link cuando lo pegás en un grupo.</figcaption>
      </figure>

      <div className={festejo.acciones}>
        <Link href={`/torneo/${id}/gestionar`} className={festejo.enlaceSecundario}>
          Ir a la gestión del torneo
        </Link>
      </div>
    </PantallaDeFestejo>
  );
}
