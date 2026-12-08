import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { construirContexto } from '@/lib/contexto';
import { obtenerMiPerfil } from '@/services/identidad/obtenerMiPerfil';
import { obtenerEquipoPublico } from '@/services/equipos/obtenerEquipoPublico';
import { obtenerGestionEquipo } from '@/services/equipos/obtenerGestionEquipo';
import { obtenerRolesEnEquipo } from '@/lib/permisos';
import { listarCiudadesCacheado } from '@/app/torneos/_datos';
import { esErrorDeAplicacion } from '@/lib/errores';
import { conNombreProducto } from '@/lib/nombreProducto';
import { FilaIntegranteGestion } from './FilaIntegranteGestion';
import { FilaInvitacionPendiente } from './FilaInvitacionPendiente';
import { PanelPendientes } from './PanelPendientes';
import { FormularioEditarEquipo } from './FormularioEditarEquipo';
import { BotonArchivarEquipo } from './BotonArchivarEquipo';
import { PanelDejarEquipo } from './PanelDejarEquipo';
import styles from './pagina.module.css';
import { CabeceraDeTarea } from '@/components/CabeceraDeTarea';
import { rutaDeIngreso } from '@/lib/volverTrasIngresar';

export const metadata: Metadata = { title: conNombreProducto('Gestionar equipo') };

/**
 * Gestión del plantel (D3: UC-11 a UC-15, UC-53) — a diferencia de la
 * ficha pública del equipo (cacheada por evento, D-04b, igual para
 * cualquier visitante), esta pantalla sí puede leer quién la mira: es
 * autenticada, no pública. Por eso el "Dejar equipo" y las acciones de
 * Capitán/Delegado se resuelven acá y no en `/equipo/[id]`.
 *
 * **Quien no es Capitán ni Delegado ve otra pantalla.** Veía esta:
 * titulada "Gestionar <equipo>", con el plantel entero —el mismo que
 * acababa de ver en la ficha— y una × chiquita al lado de su propio
 * nombre, que era "dejar el equipo" sin decirlo. Prometía una gestión
 * que esa persona no tiene y escondía la única acción que sí tiene.
 * Reportado en vivo. El permiso no cambia: cualquier integrante entra
 * acá, pero lo que encuentra ahora es lo que puede hacer.
 */
export default async function PaginaGestionarEquipo({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const contexto = await construirContexto();
  if (!contexto.usuarioId) redirect(rutaDeIngreso(`/equipo/${id}/gestionar`));

  const perfil = await obtenerMiPerfil(undefined, contexto);
  const roles = await obtenerRolesEnEquipo(perfil.id, id);
  if (roles.length === 0) redirect(`/equipo/${id}`);

  const esCapitan = roles.includes('captain');
  const puedeGestionar = esCapitan || roles.includes('delegate');

  let equipo;
  try {
    equipo = await obtenerEquipoPublico({ equipoId: id }, contexto);
  } catch (error) {
    if (esErrorDeAplicacion(error) && error.codigo === 'NO_ENCONTRADO') notFound();
    throw error;
  }

  if (!puedeGestionar) {
    return (
      <main className={styles.pagina}>
        <CabeceraDeTarea
          volverA={`/equipo/${id}`}
          contexto={equipo.nombre}
          titulo="Gestionar equipo"
        />
        <p className={styles.textoIntegrante}>
          Sos parte del plantel. Quien lleva el equipo —capitán o delegado— es quien lo edita,
          invita y arma las listas de buena fe.
        </p>
        <PanelDejarEquipo equipoId={id} perfilId={perfil.id} />
      </main>
    );
  }

  const [gestion, provincias] = await Promise.all([
    obtenerGestionEquipo({ equipoId: id }, contexto),
    listarCiudadesCacheado(),
  ]);

  return (
    <main className={styles.pagina}>
      <CabeceraDeTarea
        volverA={`/equipo/${id}`}
        contexto={equipo.nombre}
        titulo="Gestionar equipo"
      />

      <section className={styles.seccion}>
        <h2 className={styles.tituloSeccion}>Datos del equipo</h2>
        <FormularioEditarEquipo
          equipoId={id}
          nombre={equipo.nombre}
          categoriaGenero={equipo.categoriaGenero}
          modalidadHabitual={equipo.modalidadHabitual}
          ciudadId={equipo.ciudad?.id ?? ''}
          escudoUrl={equipo.escudoUrl}
          provincias={provincias}
        />
      </section>

      <section className={styles.seccion}>
        <h2 className={styles.tituloSeccion}>Plantel</h2>
        <div className={styles.lista}>
          {equipo.plantel.map((integrante) => (
            <FilaIntegranteGestion
              key={integrante.perfilId}
              equipoId={id}
              perfilId={integrante.perfilId}
              nombreVisible={integrante.nombreVisible}
              fotoUrl={integrante.fotoUrl}
              rolesEquipo={integrante.rolesEquipo}
              esUnoMismo={integrante.perfilId === perfil.id}
              esCapitanViewer={esCapitan}
            />
          ))}
          {gestion.invitacionesPendientes.map((invitacion) => (
            <FilaInvitacionPendiente
              key={`${invitacion.perfilId}:${invitacion.rol}`}
              equipoId={id}
              perfilId={invitacion.perfilId}
              nombreVisible={invitacion.nombreVisible}
              fotoUrl={invitacion.fotoUrl}
              rol={invitacion.rol}
            />
          ))}
        </div>

        <Link href={`/equipo/${id}/gestionar/invitar`} className={styles.enlaceInvitar}>
          + Invitar integrante
        </Link>

        <PanelPendientes equipoId={id} solicitudesPendientes={gestion.solicitudesPendientes} />
      </section>

      {esCapitan && (
        <section className={styles.seccion}>
          {gestion.torneoEnCursoQueBloqueaArchivado ? (
            // La acción, deshabilitada, con el motivo y la salida al lado.
            // Era una caja roja suelta, visible apenas se abría la
            // pantalla: el color de error es para lo que rechaza o
            // cancela (`08`, 6.3), y esto es una explicación.
            <>
              <button
                type="button"
                className={styles.enlacePeligro}
                disabled
                aria-describedby="motivo-no-archivar"
              >
                Archivar este equipo
              </button>
              <p id="motivo-no-archivar" className={styles.avisoBloqueo}>
                Para archivarlo, primero dalo de baja de{' '}
                {gestion.torneoEnCursoQueBloqueaArchivado.nombre}, que está en curso.{' '}
                <Link
                  href={`/torneo/${gestion.torneoEnCursoQueBloqueaArchivado.id}/equipo/${id}/baja`}
                >
                  Dar de baja del torneo
                </Link>
              </p>
            </>
          ) : (
            <BotonArchivarEquipo equipoId={id} />
          )}
        </section>
      )}
    </main>
  );
}
