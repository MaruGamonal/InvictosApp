import type { Metadata } from 'next';
import Link from 'next/link';
import { conNombreProducto } from '@/lib/nombreProducto';
import { obtenerResumenParaPublicar } from '@/services/torneos/obtenerResumenParaPublicar';
import { PanelPublicarTorneo } from '@/components/PanelPublicarTorneo';
import { BarraAccionFija } from '@/components/BarraAccionFija';
import { PanelCompartirLink } from '@/components/compartir/PanelCompartirLink';
import stylesBarra from '@/components/BarraAccionFija.module.css';
import { obtenerContextoCacheado, exigirQueOrganice } from '../_datos';
import { calcularLoQueEspera } from '../_pendientes';
import styles from './pagina.module.css';
import { ZONA_HORARIA } from '@/lib/zonaHoraria';

export const metadata: Metadata = { title: conNombreProducto('Resumen del torneo') };

function formatearFechaHora(iso: string): string {
  return new Date(iso).toLocaleDateString('es-AR', {
    timeZone: ZONA_HORARIA,
    hourCycle: 'h23',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const ESTADOS_SIN_RESULTADO_AUN = new Set(['unscheduled', 'scheduled']);

/**
 * Dashboard del torneo (diseño aprobado "Gestionar torneo" —
 * reemplaza a la pantalla única y larga de antes): de un vistazo,
 * cómo está el torneo, qué falta y qué hacer ahora. Casi todo se
 * deriva de la misma gestión ya leída — nada nuevo que consultar.
 *
 * En borrador la pantalla **es otra**: lo único que importa es
 * publicar. Esa acción vivía dentro del acordeón "Estado" de
 * Configuración —tres toques desde acá, y en su versión pobre: sin
 * explicar la visibilidad que le quedaba al torneo, sin ofrecer
 * verificar y sin decir qué datos faltaban hasta que el intento
 * fallaba—. Publicar no es un ajuste del torneo; es la decisión que lo
 * pone en el mundo, y va donde se la ve.
 *
 * **Qué contesta la pantalla.** No "¿adónde puedo ir?" sino "¿qué me
 * está esperando?". Tenía tres botones fijos —Gestionar equipos, Ver
 * fixture, Cargar resultados— que eran exactamente los mismos tres
 * destinos de las tres filas de contadores de arriba, y que eran los
 * mismos el primer día del torneo y el último. En su lugar va "Para
 * resolver": lo que está trabado ahora mismo, en orden de urgencia, y
 * la transición de estado que sigue cuando no queda nada trabado. La
 * decisión de qué entra ahí vive en `_pendientes.ts`, con su tabla de
 * casos.
 *
 * Por eso el borrador sale por su propio `return` en vez de ir
 * salpicando condicionales: lo demás de esta pantalla —próximo partido,
 * contadores, las tres acciones— no es que quede feo en borrador, es
 * que miente. "0 / 8 equipos confirmados" cuando todavía no se puede
 * inscribir nadie, y tres botones que llevan a pantallas que responden
 * que primero hay que hacer otra cosa, le compiten a la única acción
 * que sí se puede hacer.
 */
export default async function PaginaResumen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const gestion = await exigirQueOrganice(id);

  if (gestion.estado === 'draft') {
    const paraPublicar = await obtenerResumenParaPublicar(
      { torneoId: id },
      await obtenerContextoCacheado(),
    );
    return (
      <div className={`${styles.pagina} ${stylesBarra.conBarraFija}`}>
        <section className={styles.bloquePublicar}>
          <h2 className={styles.tituloPublicar}>Tu torneo todavía no está publicado</h2>
          <p className={styles.textoPublicar}>
            Mientras siga en borrador no lo ve nadie más que vos: no se puede inscribir ningún
            equipo ni compartir el enlace.
          </p>
          <PanelPublicarTorneo
            torneoId={id}
            organizacionId={paraPublicar.organizacionId}
            soyTitular={paraPublicar.soyTitular}
            organizacionVerificada={paraPublicar.organizacionVerificada}
            limitePublicadosAlcanzado={paraPublicar.limitePublicadosAlcanzado}
            camposFaltantes={paraPublicar.camposFaltantes}
            accionFija
          />
        </section>
      </div>
    );
  }

  const aprobados = gestion.inscripciones.filter((i) => i.estado === 'approved').length;
  const totalPartidos = gestion.partidos.length;
  const programados = gestion.partidos.filter((p) => p.fechaHoraProgramada !== null).length;
  const conResultado = gestion.partidos.filter(
    (p) => p.estado === 'played' || p.estado === 'walkover',
  ).length;
  const cantidadFechas = new Set(gestion.partidos.map((p) => p.numeroFecha)).size;

  const ahora = Date.now();
  const { pendientes, siguiente } = calcularLoQueEspera(gestion, ahora);
  // Nada trabado no siempre quiere decir lo mismo: con un paso siguiente
  // disponible el torneo está listo para avanzar, y con las
  // inscripciones abiertas está esperando equipos, que no es algo que el
  // organizador pueda apurar.
  const sinPendientes = siguiente
    ? 'Nada trabado: el torneo está listo para el próximo paso.'
    : gestion.estado === 'registration_open'
      ? 'Nada por ahora: el torneo está esperando que se inscriban los equipos.'
      : 'Nada por ahora.';
  const proximo = gestion.partidos
    .filter(
      (p) =>
        p.fechaHoraProgramada !== null &&
        ESTADOS_SIN_RESULTADO_AUN.has(p.estado) &&
        new Date(p.fechaHoraProgramada).getTime() >= ahora,
    )
    .sort(
      (a, b) =>
        new Date(a.fechaHoraProgramada!).getTime() - new Date(b.fechaHoraProgramada!).getTime(),
    )[0];

  return (
    <div className={`${styles.pagina} ${siguiente ? stylesBarra.conBarraFija : ''}`}>
      <p className={styles.subtitulo}>
        {aprobados} equipo{aprobados === 1 ? '' : 's'}
        {totalPartidos > 0 && ` · ${cantidadFechas} fecha${cantidadFechas === 1 ? '' : 's'}`}
      </p>

      <section className={styles.bloqueEspera}>
        <h2 className={styles.tituloEspera}>Para resolver</h2>
        {pendientes.length === 0 ? (
          <p className={styles.nadaQueResolver}>{sinPendientes}</p>
        ) : (
          <div className={styles.listaEspera}>
            {pendientes.map((pendiente) => (
              <Link key={pendiente.texto} href={pendiente.href} className={styles.filaEspera}>
                <span>{pendiente.texto}</span>
                <IconoFlecha />
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Mientras se inscriben los equipos, el link es la herramienta del
          organizador: los equipos llegan por un grupo de WhatsApp (`05`,
          sección 5: "un torneo sin inscripciones → sugerir cómo
          difundirlo"). Lo mismo que la pantalla de festejo, a mano. */}
      {gestion.estado === 'registration_open' && (
        <section className={styles.bloqueEspera}>
          <h2 className={styles.tituloEspera}>Difundí tu torneo</h2>
          <PanelCompartirLink
            url={`${process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'}/torneo/${id}`}
            titulo={gestion.nombre}
            mensaje={`Abrimos la inscripción para ${gestion.nombre}. Inscribí a tu equipo acá:`}
          />
        </section>
      )}

      {proximo ? (
        <div className={styles.tarjetaProximo}>
          <span className={styles.etiquetaProximo}>Próximo partido</span>
          <div className={styles.filaEquipos}>
            <span>{proximo.equipoLocalNombre}</span>
            <span className={styles.vs}>vs</span>
            <span>{proximo.equipoVisitanteNombre}</span>
          </div>
          <p className={styles.detalleProximo}>
            {formatearFechaHora(proximo.fechaHoraProgramada!)}
            {proximo.sedeNombre && ` · ${proximo.sedeNombre}`}
          </p>
          <Link href={`/torneo/${id}/gestionar/fixture`} className={styles.botonVerPartido}>
            Ver partido
          </Link>
        </div>
      ) : (
        <div className={styles.tarjetaProximo}>
          <span className={styles.etiquetaProximo}>Sin partido programado</span>
          <p className={styles.textoVacio}>Todavía no hay ninguno con día y hora.</p>
          {/* Decía "Programalo desde Fixture." sin llevar a ningún lado
              (`05`, principio 5): ahora lleva, como "Ver partido". */}
          <Link href={`/torneo/${id}/gestionar/fixture`} className={styles.botonVerPartido}>
            Programar partidos
          </Link>
        </div>
      )}

      <div className={styles.stats}>
        <Link href={`/torneo/${id}/gestionar/equipos`} className={styles.filaStat}>
          <span className={styles.textoStat}>
            <span className={styles.nombreStat}>Equipos</span>
            <span className={styles.valorStat}>
              {aprobados} / {gestion.cupoEquipos} confirmados
            </span>
          </span>
          <IconoFlecha />
        </Link>
        <Link href={`/torneo/${id}/gestionar/fixture`} className={styles.filaStat}>
          <span className={styles.textoStat}>
            <span className={styles.nombreStat}>Fixture</span>
            <span className={styles.valorStat}>
              {programados} / {totalPartidos} partidos programados
            </span>
          </span>
          <IconoFlecha />
        </Link>
        <Link href={`/torneo/${id}/gestionar/resultados`} className={styles.filaStat}>
          <span className={styles.textoStat}>
            <span className={styles.nombreStat}>Resultados</span>
            <span className={styles.valorStat}>
              {conResultado} / {totalPartidos} cargados
            </span>
          </span>
          <IconoFlecha />
        </Link>
      </div>

      {/* La transición de estado que destraba el torneo cuando ya no
          queda nada trabado: fija abajo, para no tener que volver
          arriba desde los contadores. */}
      {siguiente && (
        <BarraAccionFija>
          <Link href={siguiente.href} className={styles.accionSiguiente}>
            {siguiente.texto}
          </Link>
        </BarraAccionFija>
      )}
    </div>
  );
}

function IconoFlecha() {
  return (
    <svg
      className={styles.flechaStat}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}
