'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MotivoDeshabilitado } from '@/components/MotivoDeshabilitado';
import { useAvisos } from '@/components/avisos/Avisos';
import { GOLES_MAXIMOS_POR_EQUIPO } from '@/lib/marcador';
import { descuadreDeGoles, textoDelDescuadre } from '../../_sumaDeGoles';
import gestion from '../../pagina.module.css';
import styles from './carga.module.css';

/**
 * Cómo se nombra a alguien al acreditarle un gol o una tarjeta: el
 * número primero, porque quien carga viene leyendo la planilla del
 * árbitro y ahí el dato es "el 7", no el apellido. Sin número, el
 * nombre solo.
 */
function conNumero(persona: { numeroCamiseta: number | null; nombreVisible: string }): string {
  return persona.numeroCamiseta === null
    ? persona.nombreVisible
    : `${persona.numeroCamiseta} · ${persona.nombreVisible}`;
}

export interface IntegranteElegible {
  perfilId: string;
  nombreVisible: string;
  rolEnTorneo: 'player' | 'coach';
  numeroCamiseta: number | null;
}

export interface PartidoACargar {
  id: string;
  numeroFecha: number;
  equipoLocalId: string;
  equipoLocalNombre: string;
  equipoVisitanteId: string;
  equipoVisitanteNombre: string;
  version: number;
}

export interface CargaDeResultadoProps {
  torneoId: string;
  partido: PartidoACargar;
  /** Habilitados de cada equipo (UC-34), para atribuir goles y tarjetas. */
  elegiblesPorEquipo: Record<string, IntegranteElegible[]>;
}

type TipoEvento = 'goal' | 'own_goal' | 'yellow_card' | 'red_card';

/**
 * Qué se anota al tocar a alguien de la planilla: un evento (gol,
 * tarjeta, gol en contra) o la figura. Se elige una vez y queda: tres
 * goles del mismo equipo son tres toques seguidos, sin volver a elegir.
 */
type Anotacion = TipoEvento | 'figura';

const ETIQUETA_ANOTACION: Record<Anotacion, string> = {
  goal: 'Gol',
  yellow_card: 'Amarilla',
  red_card: 'Roja',
  figura: 'Figura',
  own_goal: 'En contra',
};

/**
 * El color y el ícono de cada cosa que se anota, los de la cancha: la
 * tarjeta amarilla es amarilla y la roja, roja. Se reconoce de un
 * vistazo, sin leer, y el mismo color sigue en la cuenta de cada
 * jugador y en la lista de lo anotado.
 */
const CLASE_ANOTACION: Record<Anotacion, string> = {
  goal: styles.tipoGol!,
  yellow_card: styles.tipoAmarilla!,
  red_card: styles.tipoRoja!,
  figura: styles.tipoFigura!,
  own_goal: styles.tipoEnContra!,
};

function IconoAnotacion({ tipo }: { tipo: Anotacion }) {
  return <span className={`${styles.icono} ${CLASE_ANOTACION[tipo]}`} aria-hidden />;
}

const INDICACION: Record<Anotacion, string> = {
  goal: 'Tocá a quien hizo el gol. Dos goles, dos toques.',
  yellow_card: 'Tocá a quien vio la amarilla.',
  red_card: 'Tocá a quien vio la roja.',
  figura: 'Tocá al jugador del partido.',
  own_goal: 'Tocá a quien hizo el gol en contra: cuenta para el otro equipo.',
};

/** Cómo se lee cada evento en la lista de anotados. */
const ETIQUETA_TIPO_EVENTO: Record<TipoEvento, string> = {
  goal: 'Gol',
  own_goal: 'Gol en contra',
  yellow_card: 'Amarilla',
  red_card: 'Roja',
};

interface EventoForm {
  clave: string;
  equipoId: string;
  perfilId: string;
  tipoEvento: TipoEvento;
}

/**
 * UC-33 — Lo que le puede pasar a un partido que no se jugó (`04`,
 * 4.6). La presentación ya trae el ganador: un toque en vez de elegir
 * "presentación" y después el equipo.
 */
type QuePaso =
  | { resolucion: 'postponed' }
  | { resolucion: 'cancelled' }
  | { resolucion: 'walkover'; equipoGanadorId: string };

/** Los goles que se eligen de un toque. Más que esto es raro y va por "Más". */
const GOLES_DE_UN_TOQUE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Los goles de un equipo: diez botones grandes, de 0 a 9, y un toque
 * elige. Escribir en un campo eran tres toques (el campo, el número,
 * cerrar el teclado) y el teclado tapaba la mitad de la pantalla.
 * Para 10 o más, "Más" abre un campo numérico.
 */
function SelectorDeGoles({
  equipo,
  valor,
  onCambio,
  deshabilitado,
}: {
  equipo: string;
  valor: number | null;
  onCambio: (goles: number | null) => void;
  deshabilitado: boolean;
}) {
  const [conMas, setConMas] = useState(false);
  const idTitulo = useId();
  const muchos = valor !== null && valor > 9;

  return (
    <div role="group" aria-labelledby={idTitulo} className={styles.selector}>
      <span id={idTitulo} className={styles.etiquetaEquipo}>
        Goles de {equipo}
      </span>
      <div className={styles.grillaGoles}>
        {GOLES_DE_UN_TOQUE.map((goles) => (
          <button
            key={goles}
            type="button"
            className={valor === goles ? styles.golElegido : styles.gol}
            aria-pressed={valor === goles}
            onClick={() => {
              setConMas(false);
              onCambio(goles);
            }}
            disabled={deshabilitado}
          >
            {goles}
          </button>
        ))}
        <button
          type="button"
          className={conMas || muchos ? styles.golElegido : styles.gol}
          aria-pressed={conMas || muchos}
          onClick={() => {
            setConMas(true);
            onCambio(null);
          }}
          disabled={deshabilitado}
        >
          Más
        </button>
      </div>
      {(conMas || muchos) && (
        <input
          type="number"
          min={10}
          max={GOLES_MAXIMOS_POR_EQUIPO}
          inputMode="numeric"
          autoFocus
          className={styles.campoMuchos}
          aria-label={`Goles de ${equipo} (10 o más)`}
          value={valor ?? ''}
          onChange={(evento) => {
            const numero = Number(evento.target.value);
            onCambio(
              evento.target.value === '' || !Number.isInteger(numero) || numero < 0
                ? null
                : Math.min(numero, GOLES_MAXIMOS_POR_EQUIPO),
            );
          }}
          disabled={deshabilitado}
        />
      )}
    </div>
  );
}

/**
 * La planilla, a toques: se elige qué se anota (gol, tarjeta, figura)
 * y se toca a la persona. Antes eran dos desplegables y un botón por
 * cada gol —quién, qué, agregar—; ahora un gol es un toque.
 */
function PlanillaDelPartido({
  partido,
  elegiblesPorEquipo,
  eventos,
  setEventos,
  jugadorDelPartido,
  setJugadorDelPartido,
  deshabilitado,
}: {
  partido: PartidoACargar;
  elegiblesPorEquipo: Record<string, IntegranteElegible[]>;
  eventos: EventoForm[];
  setEventos: (cambio: (actual: EventoForm[]) => EventoForm[]) => void;
  jugadorDelPartido: string;
  setJugadorDelPartido: (perfilId: string) => void;
  deshabilitado: boolean;
}) {
  const [anotacion, setAnotacion] = useState<Anotacion>('goal');
  const idIndicacion = useId();
  const equipos = [
    { id: partido.equipoLocalId, nombre: partido.equipoLocalNombre },
    { id: partido.equipoVisitanteId, nombre: partido.equipoVisitanteNombre },
  ];
  const todos = equipos.flatMap((equipo) =>
    (elegiblesPorEquipo[equipo.id] ?? []).map((persona) => ({ ...persona, equipo })),
  );
  const hayJugadores = todos.some((persona) => persona.rolEnTorneo === 'player');
  // Al cuerpo técnico sólo se le anotan tarjetas; la figura y los goles
  // son de jugadores.
  const soloJugadores = anotacion !== 'yellow_card' && anotacion !== 'red_card';
  const anotaciones = (Object.keys(ETIQUETA_ANOTACION) as Anotacion[]).filter(
    (tipo) => tipo !== 'figura' || hayJugadores,
  );
  const figura = todos.find((persona) => persona.perfilId === jugadorDelPartido);

  function tocar(equipoId: string, perfilId: string) {
    if (anotacion === 'figura') {
      // Tocar a la figura otra vez la saca: es una sola.
      setJugadorDelPartido(perfilId === jugadorDelPartido ? '' : perfilId);
      return;
    }
    setEventos((actual) => [
      ...actual,
      { clave: `${Date.now()}-${Math.random()}`, equipoId, perfilId, tipoEvento: anotacion },
    ]);
  }

  function nombreDe(perfilId: string): string {
    const persona = todos.find((p) => p.perfilId === perfilId);
    return persona ? conNumero(persona) : '';
  }

  return (
    <div className={styles.detalle}>
      <div role="group" aria-label="Qué anotás" className={styles.anotaciones}>
        {anotaciones.map((tipo) => (
          <button
            key={tipo}
            type="button"
            className={`${tipo === anotacion ? styles.anotacionElegida : styles.anotacion} ${CLASE_ANOTACION[tipo]}`}
            aria-pressed={tipo === anotacion}
            onClick={() => setAnotacion(tipo)}
            disabled={deshabilitado}
          >
            <IconoAnotacion tipo={tipo} />
            {ETIQUETA_ANOTACION[tipo]}
          </button>
        ))}
      </div>
      <p id={idIndicacion} className={styles.indicacion}>
        {INDICACION[anotacion]}
      </p>

      {equipos.map((equipo) => {
        const personas = (elegiblesPorEquipo[equipo.id] ?? []).filter(
          (persona) => !soloJugadores || persona.rolEnTorneo === 'player',
        );
        if (personas.length === 0) return null;
        return (
          <div
            key={equipo.id}
            role="group"
            aria-label={equipo.nombre}
            aria-describedby={idIndicacion}
            className={styles.equipoPlanilla}
          >
            <span className={styles.tituloEquipoPlanilla}>{equipo.nombre}</span>
            <div className={styles.grillaPersonas}>
              {personas.map((persona) => {
                const cuenta =
                  anotacion === 'figura'
                    ? 0
                    : eventos.filter(
                        (e) => e.perfilId === persona.perfilId && e.tipoEvento === anotacion,
                      ).length;
                const esFigura = anotacion === 'figura' && persona.perfilId === jugadorDelPartido;
                return (
                  <button
                    key={persona.perfilId}
                    type="button"
                    className={esFigura ? styles.personaElegida : styles.persona}
                    aria-pressed={anotacion === 'figura' ? esFigura : undefined}
                    aria-label={`${conNumero(persona)}${persona.rolEnTorneo === 'coach' ? ' (DT)' : ''}`}
                    onClick={() => tocar(equipo.id, persona.perfilId)}
                    disabled={deshabilitado}
                  >
                    {persona.numeroCamiseta !== null && (
                      <span className={styles.numeroPersona}>{persona.numeroCamiseta}</span>
                    )}
                    <span className={styles.nombrePersona}>
                      {persona.rolEnTorneo === 'coach'
                        ? `DT ${persona.nombreVisible}`
                        : persona.nombreVisible}
                    </span>
                    {/* Cuántos lleva de lo que se está anotando; la lista
                        de abajo lo dice entero para el lector de pantalla. */}
                    {cuenta > 0 && (
                      <span
                        className={`${styles.cuentaPersona} ${CLASE_ANOTACION[anotacion]}`}
                        aria-hidden
                      >
                        {cuenta}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {(eventos.length > 0 || figura) && (
        <div className={styles.anotados}>
          <span className={styles.tituloEquipoPlanilla}>Anotado</span>
          <ul className={styles.listaAnotados}>
            {figura && (
              <li className={styles.filaAnotado}>
                <span className={styles.textoAnotado}>
                  <IconoAnotacion tipo="figura" />
                  <span>
                    <strong>Figura</strong> · {conNumero(figura)}
                  </span>
                </span>
                <button
                  type="button"
                  className={styles.quitar}
                  aria-label={`Quitar figura: ${conNumero(figura)}`}
                  onClick={() => setJugadorDelPartido('')}
                  disabled={deshabilitado}
                >
                  ×
                </button>
              </li>
            )}
            {eventos.map((evento) => (
              <li key={evento.clave} className={styles.filaAnotado}>
                <span className={styles.textoAnotado}>
                  <IconoAnotacion tipo={evento.tipoEvento} />
                  <span>
                    <strong>{ETIQUETA_TIPO_EVENTO[evento.tipoEvento]}</strong> ·{' '}
                    {nombreDe(evento.perfilId)}
                  </span>
                </span>
                <button
                  type="button"
                  className={styles.quitar}
                  aria-label={`Quitar ${ETIQUETA_TIPO_EVENTO[evento.tipoEvento].toLowerCase()}: ${nombreDe(evento.perfilId)}`}
                  onClick={() =>
                    setEventos((actual) => actual.filter((e) => e.clave !== evento.clave))
                  }
                  disabled={deshabilitado}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * UC-31 — Cargar el resultado de un partido, pensado para quien está en
 * la cancha con el partido recién terminado: el árbitro o el planillero,
 * con una mano.
 *
 * **Tres toques.** Los goles del local, los del visitante y "Guardar".
 * El marcador grande de arriba y el texto del botón ("Guardar 3 – 1")
 * repiten lo elegido, así que no hace falta una confirmación aparte —
 * sería un cuarto toque.
 *
 * Lo demás también va a toques, sin desplegables ni teclado: la
 * planilla (un toque por gol o tarjeta) y "No se jugó" (qué pasó y
 * guardar). Queda cerrado y abajo porque es opcional.
 */
export function CargaDeResultado({ torneoId, partido, elegiblesPorEquipo }: CargaDeResultadoProps) {
  const router = useRouter();
  const avisos = useAvisos();
  const [golesLocal, setGolesLocal] = useState<number | null>(null);
  const [golesVisitante, setGolesVisitante] = useState<number | null>(null);
  const [eventos, setEventos] = useState<EventoForm[]>([]);
  const [jugadorDelPartido, setJugadorDelPartido] = useState('');
  const [detalleAbierto, setDetalleAbierto] = useState(false);
  const [noSeJugoAbierto, setNoSeJugoAbierto] = useState(false);
  const [quePaso, setQuePaso] = useState<QuePaso | null>(null);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);

  const hayElegibles =
    (elegiblesPorEquipo[partido.equipoLocalId] ?? []).length > 0 ||
    (elegiblesPorEquipo[partido.equipoVisitanteId] ?? []).length > 0;

  const marcadorCompleto = golesLocal !== null && golesVisitante !== null;
  const faltan =
    golesLocal === null && golesVisitante === null
      ? 'Elegí los goles de los dos equipos.'
      : golesLocal === null
        ? `Faltan los goles de ${partido.equipoLocalNombre}.`
        : golesVisitante === null
          ? `Faltan los goles de ${partido.equipoVisitanteNombre}.`
          : null;
  const idMotivoGuardar = `motivo-guardar-${partido.id}`;
  const idMotivoNoSeJugo = `motivo-no-se-jugo-${partido.id}`;
  // UC-34 — avisa, no bloquea: el botón de guardar sigue igual.
  const descuadre = marcadorCompleto
    ? descuadreDeGoles(eventos, partido.equipoLocalId, partido.equipoVisitanteId, {
        local: golesLocal,
        visitante: golesVisitante,
      })
    : null;
  const volverALaLista = `/torneo/${torneoId}/gestionar/resultados`;

  const opcionesQuePaso: { valor: QuePaso; etiqueta: string; aviso: string }[] = [
    { valor: { resolucion: 'postponed' }, etiqueta: 'Se suspendió', aviso: 'Suspendido' },
    {
      valor: { resolucion: 'walkover', equipoGanadorId: partido.equipoLocalId },
      etiqueta: `Ganó ${partido.equipoLocalNombre} por presentación`,
      aviso: `Ganó ${partido.equipoLocalNombre} por presentación`,
    },
    {
      valor: { resolucion: 'walkover', equipoGanadorId: partido.equipoVisitanteId },
      etiqueta: `Ganó ${partido.equipoVisitanteNombre} por presentación`,
      aviso: `Ganó ${partido.equipoVisitanteNombre} por presentación`,
    },
    { valor: { resolucion: 'cancelled' }, etiqueta: 'Se anuló', aviso: 'Anulado' },
  ];
  const mismaOpcion = (a: QuePaso | null, b: QuePaso) =>
    a !== null &&
    a.resolucion === b.resolucion &&
    (a.resolucion !== 'walkover' ||
      (b.resolucion === 'walkover' && a.equipoGanadorId === b.equipoGanadorId));

  async function guardar() {
    if (golesLocal === null || golesVisitante === null) return;
    setEnviando(true);
    const enCurso = avisos.cargando('Guardando resultado…');
    try {
      const respuesta = await fetch('/api/partidos/cargar-resultado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partidoId: partido.id,
          version: partido.version,
          golesLocal,
          golesVisitante,
          ...(eventos.length > 0
            ? {
                eventos: eventos.map((evento) => ({
                  perfilId: evento.perfilId,
                  equipoId: evento.equipoId,
                  tipoEvento: evento.tipoEvento,
                })),
              }
            : {}),
          ...(jugadorDelPartido ? { jugadorDelPartidoPerfilId: jugadorDelPartido } : {}),
        }),
      });
      const cuerpo = await respuesta.json();
      if (!respuesta.ok || !cuerpo.ok) {
        avisos.error(cuerpo?.error?.mensaje ?? 'No pudimos guardar el resultado.', enCurso);
        setEnviando(false);
        return;
      }
      avisos.exito(
        `Guardado: ${partido.equipoLocalNombre} ${golesLocal} – ${golesVisitante} ${partido.equipoVisitanteNombre}`,
        enCurso,
      );
      // De vuelta a la lista, para elegir el próximo partido.
      router.push(volverALaLista);
      router.refresh();
    } catch {
      avisos.error('No pudimos conectar. Probá de nuevo.', enCurso);
      setEnviando(false);
    }
  }

  async function registrarNoDisputado() {
    if (!quePaso) return;
    setEnviando(true);
    const enCurso = avisos.cargando('Guardando…');
    try {
      const respuesta = await fetch('/api/partidos/no-disputado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partidoId: partido.id,
          resolucion: quePaso.resolucion,
          ...(quePaso.resolucion === 'walkover'
            ? { equipoGanadorId: quePaso.equipoGanadorId }
            : {}),
          ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
        }),
      });
      const cuerpo = await respuesta.json();
      // `fetch` no lanza con 4xx: sin esto, un rechazo se vería como éxito.
      if (!respuesta.ok || !cuerpo.ok) {
        avisos.error(cuerpo?.error?.mensaje ?? 'No pudimos guardar el cambio.', enCurso);
        setEnviando(false);
        return;
      }
      avisos.exito(
        opcionesQuePaso.find((opcion) => mismaOpcion(quePaso, opcion.valor))?.aviso ?? 'Listo',
        enCurso,
      );
      router.push(volverALaLista);
      router.refresh();
    } catch {
      avisos.error('No pudimos conectar. Probá de nuevo.', enCurso);
      setEnviando(false);
    }
  }

  return (
    <div className={styles.carga}>
      {/* Lo elegido, grande: se lee de un vistazo antes de guardar. */}
      <div className={styles.marcador} aria-hidden>
        <span className={styles.nombreMarcador}>{partido.equipoLocalNombre}</span>
        <span className={`${styles.numerosMarcador} fuente-display`}>
          {golesLocal ?? '–'}
          <span className={styles.separadorMarcador}>:</span>
          {golesVisitante ?? '–'}
        </span>
        <span className={styles.nombreMarcador}>{partido.equipoVisitanteNombre}</span>
      </div>

      <SelectorDeGoles
        equipo={partido.equipoLocalNombre}
        valor={golesLocal}
        onCambio={setGolesLocal}
        deshabilitado={enviando}
      />
      <SelectorDeGoles
        equipo={partido.equipoVisitanteNombre}
        valor={golesVisitante}
        onCambio={setGolesVisitante}
        deshabilitado={enviando}
      />

      {descuadre && (
        <p className={gestion.avisoDescuadre} role="status">
          {textoDelDescuadre(descuadre, partido.equipoLocalNombre, partido.equipoVisitanteNombre)}
        </p>
      )}

      <button
        type="button"
        className={styles.botonGuardar}
        onClick={guardar}
        disabled={enviando || !marcadorCompleto}
        aria-describedby={faltan ? idMotivoGuardar : undefined}
      >
        {enviando
          ? 'Guardando…'
          : marcadorCompleto
            ? `Guardar ${golesLocal} – ${golesVisitante}`
            : 'Guardar resultado'}
      </button>
      <MotivoDeshabilitado id={idMotivoGuardar} motivo={faltan} />

      {/* Lo opcional, cerrado y abajo: la acción principal queda a la vista. */}
      <div className={styles.opcionales}>
        {hayElegibles ? (
          <button
            type="button"
            className={styles.botonOpcional}
            aria-expanded={detalleAbierto}
            onClick={() => setDetalleAbierto((abierto) => !abierto)}
          >
            {detalleAbierto
              ? 'Ocultar goleadores, tarjetas y figura'
              : 'Goleadores, tarjetas y figura (opcional)'}
          </button>
        ) : (
          // Goleadores, tarjetas y figura salen de la lista de buena fe:
          // sin habilitados no hay a quién elegir.
          <p className={gestion.notaResultado}>
            Para anotar goleadores y figura, los equipos tienen que cargar su lista de buena fe.
          </p>
        )}

        {detalleAbierto && (
          <PlanillaDelPartido
            partido={partido}
            elegiblesPorEquipo={elegiblesPorEquipo}
            eventos={eventos}
            setEventos={setEventos}
            jugadorDelPartido={jugadorDelPartido}
            setJugadorDelPartido={setJugadorDelPartido}
            deshabilitado={enviando}
          />
        )}

        {/* UC-33 — Abajo de todo y como acción secundaria: lo habitual
            es que el partido se haya jugado. Tres toques también: "No
            se jugó", qué pasó y guardar. */}
        {!noSeJugoAbierto ? (
          <button
            type="button"
            className={styles.botonOpcional}
            onClick={() => setNoSeJugoAbierto(true)}
          >
            No se jugó
          </button>
        ) : (
          <div className={styles.detalle}>
            <div role="group" aria-label="Qué pasó" className={styles.opcionesQuePaso}>
              <span className={styles.tituloEquipoPlanilla}>Qué pasó</span>
              {opcionesQuePaso.map((opcion) => {
                const elegida = mismaOpcion(quePaso, opcion.valor);
                return (
                  <button
                    key={opcion.etiqueta}
                    type="button"
                    className={elegida ? styles.opcionElegida : styles.opcion}
                    aria-pressed={elegida}
                    onClick={() => setQuePaso(opcion.valor)}
                    disabled={enviando}
                  >
                    {opcion.etiqueta}
                  </button>
                );
              })}
            </div>

            <label className={styles.campoMotivo}>
              Motivo (opcional)
              <input
                type="text"
                value={motivo}
                placeholder="Ej.: se inundó la cancha"
                onChange={(evento) => setMotivo(evento.target.value)}
                disabled={enviando}
              />
            </label>

            <div className={styles.filaBotones}>
              <button
                type="button"
                className={styles.botonOpcional}
                onClick={() => {
                  setNoSeJugoAbierto(false);
                  setQuePaso(null);
                  setMotivo('');
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={styles.botonGuardarChico}
                onClick={registrarNoDisputado}
                disabled={enviando || !quePaso}
                aria-describedby={!quePaso ? idMotivoNoSeJugo : undefined}
              >
                Guardar
              </button>
            </div>
            <MotivoDeshabilitado
              id={idMotivoNoSeJugo}
              motivo={!quePaso ? 'Elegí qué pasó con el partido.' : null}
            />
          </div>
        )}
      </div>
    </div>
  );
}
