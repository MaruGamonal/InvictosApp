import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { construirContexto } from '@/lib/contexto';
import { esErrorDeAplicacion } from '@/lib/errores';
import { conNombreProducto } from '@/lib/nombreProducto';
import { obtenerRolesEnEquipo } from '@/lib/permisos';
import { obtenerMiPerfil } from '@/services/identidad/obtenerMiPerfil';
import { obtenerEquipoPublico } from '@/services/equipos/obtenerEquipoPublico';
import { Escudo } from '@/components/Escudo';
import { PanelCompartirLink } from '@/components/compartir/PanelCompartirLink';
import { PantallaDeFestejo } from '@/components/compartir/PantallaDeFestejo';
import festejo from '@/components/compartir/PantallaDeFestejo.module.css';

export const metadata: Metadata = { title: conNombreProducto('Equipo creado') };

/**
 * Adonde lleva "Crear equipo" (etapa 1 de la propuesta de gamificación
 * y compartir). Lo que sigue a crear un equipo es armar el plantel, y
 * la forma más corta es el link de la ficha: quien lo abre toca
 * "Sumarme" y ya está adentro (UC-53, sumarse es inmediato). Antes se
 * iba directo a la ficha, con el link escondido detrás del ícono de
 * compartir.
 *
 * Es de quien integra el equipo: a cualquier otro lo manda a la ficha.
 */
export default async function PaginaEquipoCreado({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contexto = await construirContexto();
  if (!contexto.usuarioId) redirect('/ingresar');

  const perfil = await obtenerMiPerfil(undefined, contexto);
  const roles = await obtenerRolesEnEquipo(perfil.id, id);
  if (roles.length === 0) redirect(`/equipo/${id}`);

  let equipo;
  try {
    equipo = await obtenerEquipoPublico({ equipoId: id }, contexto);
  } catch (error) {
    if (esErrorDeAplicacion(error) && error.codigo === 'NO_ENCONTRADO') notFound();
    throw error;
  }

  const urlDelSitio = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  return (
    <PantallaDeFestejo
      modo="jugador"
      titulo="¡Tu equipo ya existe!"
      nombre={equipo.nombre}
      insignia={<Escudo src={equipo.escudoUrl} nombre={equipo.nombre} tamano={72} />}
      texto="Ahora, a armar el plantel: mandales este link a tus compañeros. Lo abren, tocan Sumarme y ya están adentro."
    >
      <PanelCompartirLink
        url={`${urlDelSitio}/equipo/${id}`}
        titulo={equipo.nombre}
        mensaje={`Sumate a ${equipo.nombre} en la app para jugar los torneos con nosotros:`}
      />

      <div className={festejo.acciones}>
        <Link href={`/equipo/${id}/gestionar/invitar`} className={festejo.enlaceSecundario}>
          Invitar integrante
        </Link>
        <Link href={`/equipo/${id}`} className={festejo.enlaceSecundario}>
          Ver el equipo
        </Link>
      </div>
    </PantallaDeFestejo>
  );
}
