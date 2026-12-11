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
import { PanelCompartirLink } from '@/components/compartir/PanelCompartirLink';

export const metadata: Metadata = { title: conNombreProducto('Gestionar equipo') };

/**
 * Gestión del plantel (D3: UC-11 a UC-15, UC-53) — a diferencia de la
 * ficha pública del equipo (cacheada por evento, D-04b, igual para
 * cualquier visitante), esta pantalla sí puede leer quién la mira: es
 * autenticada, no pública. Por eso el "Dejar equipo" y las acciones de
 * Capitán/Delegado se resuelven acá y no en `/equipo/[id]`.
 *
 * **La pantalla es de todo el plantel**, con cualquier rol: el equipo se
 * gestiona entre todos. Hubo una versión que le mostraba a quien no era
 * capitán ni delegado un párrafo y un botón para irse, correcta mientras
 * no podía hacer nada más; cuando el permiso se abrió en los servicios y
 * esto no se tocó, los jugadores quedaron con el permiso y sin la
 * pantalla (reportado en vivo).
 */
export default async function PaginaGestionarEquipo({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const contexto = await construirContexto();
  if (!contexto.usuarioId) redirect('/ingresar');

  const perfil = await obtenerMiPerfil(undefined, contexto);
  const roles = await obtenerRolesEnEquipo(perfil.id, id);
  if (roles.length === 0) redirect(`/equipo/${id}`);

  /**
   * Tres niveles, los mismos que `verificarPermisoEquipo`:
   *
   * - **integrar el plantel** alcanza para esta pantalla entera —
   *   editar, invitar, resolver solicitudes—, desde que el equipo se
   *   gestiona entre todos;
   * - **capitán o delegado** para sacar a otra persona;
   * - **capitán** para designar roles y archivar el equipo.
   *
   * Antes la pantalla era de capitán y delegado, y al resto le mostraba
   * un párrafo y un botón para irse. Abrir el permiso en el servicio sin
   * tocar esto dejó a los jugadores con el permiso y sin la pantalla —
   * reportado en vivo.
   */
  const esCapitan = roles.includes('captain');
  const puedeQuitarIntegrantes = esCapitan || roles.includes('delegate');

  let equipo;
  try {
    equipo = await obtenerEquipoPublico({ equipoId: id }, contexto);
  } catch (error) {
    if (esErrorDeAplicacion(error) && error.codigo === 'NO_ENCONTRADO') notFound();
    throw error;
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
              puedeQuitarIntegrantes={puedeQuitarIntegrantes}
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

        {/* El camino corto para sumar gente: el link de la ficha. Quien lo
            abre toca "Sumarme" y ya queda en el plantel (UC-53). La
            invitación por email queda como la otra forma. */}
        <div className={styles.bloqueSumarGente}>
          <p className={styles.notaSumarGente}>
            <strong>Sumá gente al plantel:</strong> mandá el link, tocan Sumarme y ya están adentro.
          </p>
          <PanelCompartirLink
            url={`${process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'}/equipo/${id}`}
            titulo={equipo.nombre}
            mensaje={`Sumate a ${equipo.nombre} en la app para jugar los torneos con nosotros:`}
          />
        </div>

        <Link href={`/equipo/${id}/gestionar/invitar`} className={styles.enlaceInvitar}>
          + Invitar integrante
        </Link>

        <PanelPendientes equipoId={id} solicitudesPendientes={gestion.solicitudesPendientes} />
      </section>

      {/* El capitán no se va sin designar reemplazo: pasa la capitanía
          desde "Más opciones" de la otra persona y ahí sí puede irse. */}
      {!esCapitan && (
        <section className={styles.seccion}>
          <PanelDejarEquipo equipoId={id} perfilId={perfil.id} />
        </section>
      )}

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
