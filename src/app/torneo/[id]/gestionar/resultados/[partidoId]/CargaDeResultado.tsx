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

/** UC-33 — Las tres cosas que le pueden pasar a un partido que no se jugó (`04`, 4.6). */
type Resolucion = 'postponed' | 'walkover' | 'cancelled';

const ETIQUETA_RESOLUCION: Record<Resolucion, string> = {
  postponed: 'Suspendido',
  walkover: 'Ganado por presentación',
  cancelled: 'Anulado',
};

interface NoDisputadoForm {
  resolucion: Resolucion;
  equipoGanadorId: string;
  motivo: string;
}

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
 * UC-31 — Cargar el resultado de un partido, pensado para quien está en
 * la cancha con el partido recién terminado: el árbitro o el planillero,
 * con una mano.
 *
 * **Tres toques.** Los goles del local, los del visitante y "Guardar".
 * El marcador grande de arriba y el texto del botón ("Guardar 3 – 1")
 * repiten lo elegido, así que no hace falta una confirmación aparte —
 * sería un cuarto toque.
 *
 * Goleadores, tarjetas, figura y "No se jugó" siguen acá, pero cerrados
 * y abajo: son opcionales, y antes ocupaban la mitad de cada tarjeta de
 * la lista y escondían la acción principal.
 */
export function CargaDeResultado({ torneoId, partido, elegiblesPorEquipo }: CargaDeResultadoProps) {
  const router = useRouter();
  const avisos = useAvisos();
  const idBase = useId();
  const [golesLocal, setGolesLocal] = useState<number | null>(null);
  const [golesVisitante, setGolesVisitante] = useState<number | null>(null);
  const [eventos, setEventos] = useState<EventoForm[]>([]);
  const [jugadorDelPartido, setJugadorDelPartido] = useState('');
  const [detalleAbierto, setDetalleAbierto] = useState(false);
  const [noDisputado, setNoDisputado] = useState<NoDisputadoForm | null>(null);
  const [enviando, setEnviando] = useState(false);

  const elegiblesLocal = elegiblesPorEquipo[partido.equipoLocalId] ?? [];
  const elegiblesVisitante = elegiblesPorEquipo[partido.equipoVisitanteId] ?? [];
  const hayElegibles = elegiblesLocal.length > 0 || elegiblesVisitante.length > 0;
  const jugadoresLocal = elegiblesLocal.filter((persona) => persona.rolEnTorneo === 'player');
  const jugadoresVisitante = elegiblesVisitante.filter(
    (persona) => persona.rolEnTorneo === 'player',
  );
  const hayJugadores = jugadoresLocal.length > 0 || jugadoresVisitante.length > 0;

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
  // UC-34 — avisa, no bloquea: el botón de guardar sigue igual.
  const descuadre = marcadorCompleto
    ? descuadreDeGoles(eventos, partido.equipoLocalId, partido.equipoVisitanteId, {
        local: golesLocal,
        visitante: golesVisitante,
      })
    : null;
  const faltaGanador = noDisputado?.resolucion === 'walkover' && !noDisputado.equipoGanadorId;
  const volverALaLista = `/torneo/${torneoId}/gestionar/resultados`;

  function rolDe(equipoId: string, perfilId: string): 'player' | 'coach' | undefined {
    return elegiblesPorEquipo[equipoId]?.find((persona) => persona.perfilId === perfilId)
      ?.rolEnTorneo;
  }

  function tiposPermitidos(equipoId: string, perfilId: string): TipoEvento[] {
    const rol = rolDe(equipoId, perfilId);
    if (rol === 'coach') return ['yellow_card', 'red_card'];
    if (rol === 'player') return ['goal', 'own_goal', 'yellow_card', 'red_card'];
    return [];
  }

  function agregarEvento() {
    const primerElegible = elegiblesLocal[0] ?? elegiblesVisitante[0];
    if (!primerElegible) return;
    const equipoId = elegiblesLocal.includes(primerElegible)
      ? partido.equipoLocalId
      : partido.equipoVisitanteId;
    const tipos = tiposPermitidos(equipoId, primerElegible.perfilId);
    setEventos((actual) => [
      ...actual,
      {
        clave: `${Date.now()}-${Math.random()}`,
        equipoId,
        perfilId: primerElegible.perfilId,
        tipoEvento: tipos[0] ?? 'goal',
      },
    ]);
  }

  function actualizarQuien(clave: string, equipoId: string, perfilId: string) {
    const tipos = tiposPermitidos(equipoId, perfilId);
    setEventos((actual) =>
      actual.map((evento) =>
        evento.clave === clave
          ? { ...evento, equipoId, perfilId, tipoEvento: tipos[0] ?? evento.tipoEvento }
          : evento,
      ),
    );
  }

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
    if (!noDisputado || faltaGanador) return;
    setEnviando(true);
    const enCurso = avisos.cargando('Guardando…');
    try {
      const respuesta = await fetch('/api/partidos/no-disputado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partidoId: partido.id,
          resolucion: noDisputado.resolucion,
          ...(noDisputado.resolucion === 'walkover'
            ? { equipoGanadorId: noDisputado.equipoGanadorId }
            : {}),
          ...(noDisputado.motivo.trim() ? { motivo: noDisputado.motivo.trim() } : {}),
        }),
      });
      const cuerpo = await respuesta.json();
      // `fetch` no lanza con 4xx: sin esto, un rechazo se vería como éxito.
      if (!respuesta.ok || !cuerpo.ok) {
        avisos.error(cuerpo?.error?.mensaje ?? 'No pudimos guardar el cambio.', enCurso);
        setEnviando(false);
        return;
      }
      avisos.exito(ETIQUETA_RESOLUCION[noDisputado.resolucion], enCurso);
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
          <div className={styles.detalle}>
            {hayJugadores && (
              <label className={gestion.campoJugadorDelPartido}>
                Jugador del partido
                <select
                  aria-label="Jugador del partido"
                  value={jugadorDelPartido}
                  onChange={(evento) => setJugadorDelPartido(evento.target.value)}
                >
                  <option value="">Sin elegir</option>
                  {jugadoresLocal.length > 0 && (
                    <optgroup label={partido.equipoLocalNombre}>
                      {jugadoresLocal.map((persona) => (
                        <option key={persona.perfilId} value={persona.perfilId}>
                          {conNumero(persona)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {jugadoresVisitante.length > 0 && (
                    <optgroup label={partido.equipoVisitanteNombre}>
                      {jugadoresVisitante.map((persona) => (
                        <option key={persona.perfilId} value={persona.perfilId}>
                          {conNumero(persona)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
            )}

            <div className={gestion.listaEventos}>
              {eventos.map((evento) => {
                const tipos = tiposPermitidos(evento.equipoId, evento.perfilId);
                return (
                  <div key={evento.clave} className={gestion.filaEvento}>
                    <select
                      aria-label="Quién"
                      id={`${idBase}-${evento.clave}-quien`}
                      value={`${evento.equipoId}::${evento.perfilId}`}
                      onChange={(cambio) => {
                        const [equipoId, perfilId] = cambio.target.value.split('::');
                        actualizarQuien(evento.clave, equipoId!, perfilId!);
                      }}
                    >
                      {elegiblesLocal.length > 0 && (
                        <optgroup label={partido.equipoLocalNombre}>
                          {elegiblesLocal.map((persona) => (
                            <option
                              key={persona.perfilId}
                              value={`${partido.equipoLocalId}::${persona.perfilId}`}
                            >
                              {conNumero(persona)}
                              {persona.rolEnTorneo === 'coach' ? ' (DT)' : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {elegiblesVisitante.length > 0 && (
                        <optgroup label={partido.equipoVisitanteNombre}>
                          {elegiblesVisitante.map((persona) => (
                            <option
                              key={persona.perfilId}
                              value={`${partido.equipoVisitanteId}::${persona.perfilId}`}
                            >
                              {conNumero(persona)}
                              {persona.rolEnTorneo === 'coach' ? ' (DT)' : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <select
                      aria-label="Tipo de evento"
                      value={evento.tipoEvento}
                      onChange={(cambio) =>
                        setEventos((actual) =>
                          actual.map((e) =>
                            e.clave === evento.clave
                              ? { ...e, tipoEvento: cambio.target.value as TipoEvento }
                              : e,
                          ),
                        )
                      }
                    >
                      {tipos.map((tipo) => (
                        <option key={tipo} value={tipo}>
                          {ETIQUETA_TIPO_EVENTO[tipo]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={gestion.botonPeligroChico}
                      onClick={() =>
                        setEventos((actual) => actual.filter((e) => e.clave !== evento.clave))
                      }
                      aria-label="Quitar"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                className={gestion.botonSecundarioChico}
                onClick={agregarEvento}
              >
                + Agregar gol o tarjeta
              </button>
            </div>
          </div>
        )}

        {/* UC-33 — Abajo de todo y como acción secundaria: lo habitual
            es que el partido se haya jugado. */}
        {!noDisputado ? (
          <button
            type="button"
            className={styles.botonOpcional}
            onClick={() =>
              setNoDisputado({ resolucion: 'postponed', equipoGanadorId: '', motivo: '' })
            }
          >
            No se jugó
          </button>
        ) : (
          <div className={gestion.formNoDisputado}>
            <label>
              Qué pasó
              <select
                aria-label={`Qué pasó con ${partido.equipoLocalNombre} vs ${partido.equipoVisitanteNombre}`}
                value={noDisputado.resolucion}
                onChange={(evento) =>
                  setNoDisputado({
                    ...noDisputado,
                    resolucion: evento.target.value as Resolucion,
                    equipoGanadorId: '',
                  })
                }
              >
                {(Object.keys(ETIQUETA_RESOLUCION) as Resolucion[]).map((valor) => (
                  <option key={valor} value={valor}>
                    {ETIQUETA_RESOLUCION[valor]}
                  </option>
                ))}
              </select>
            </label>

            {/* Sólo cuando hace falta: una presentación necesita saber
                quién ganó; una suspensión, no. */}
            {noDisputado.resolucion === 'walkover' && (
              <label>
                Ganó
                <select
                  aria-label="Equipo ganador por presentación"
                  value={noDisputado.equipoGanadorId}
                  onChange={(evento) =>
                    setNoDisputado({ ...noDisputado, equipoGanadorId: evento.target.value })
                  }
                >
                  <option value="">Elegí un equipo</option>
                  <option value={partido.equipoLocalId}>{partido.equipoLocalNombre}</option>
                  <option value={partido.equipoVisitanteId}>{partido.equipoVisitanteNombre}</option>
                </select>
              </label>
            )}

            <label>
              Motivo (opcional)
              <input
                type="text"
                aria-label="Motivo"
                value={noDisputado.motivo}
                onChange={(evento) =>
                  setNoDisputado({ ...noDisputado, motivo: evento.target.value })
                }
              />
            </label>

            <div className={gestion.filaBotonesNoDisputado}>
              <button
                type="button"
                className={gestion.botonSecundarioChico}
                onClick={() => setNoDisputado(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={styles.botonGuardarChico}
                onClick={registrarNoDisputado}
                disabled={enviando || faltaGanador}
                aria-describedby={faltaGanador ? `motivo-ganador-${partido.id}` : undefined}
              >
                Guardar
              </button>
            </div>
            <MotivoDeshabilitado
              id={`motivo-ganador-${partido.id}`}
              motivo={faltaGanador ? 'Elegí qué equipo ganó por presentación.' : null}
            />
          </div>
        )}
      </div>
    </div>
  );
}
