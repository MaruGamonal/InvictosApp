'use client';

import { useState } from 'react';
import { Escudo } from '@/components/Escudo';
import { Badge } from '@/components/Badge';
import type { IntegranteListaDeBuenaFe } from '@/services/inscripciones/obtenerListaDeBuenaFe';
import styles from './pagina.module.css';
import { MotivoDeshabilitado } from '@/components/MotivoDeshabilitado';

interface Props {
  torneoId: string;
  equipoId: string;
  integrantes: IntegranteListaDeBuenaFe[];
  minJugadores: number | null;
  maxJugadores: number | null;
  cerrada: boolean;
}

/** Jugador si tiene el rol, si no DT, si no delegado — el mismo criterio que cuenta para el cupo de jugadores. */
function inferirRolEnTorneo(
  rolesEquipo: IntegranteListaDeBuenaFe['rolesEquipo'],
): 'player' | 'coach' | 'delegate' {
  if (rolesEquipo.includes('player')) return 'player';
  if (rolesEquipo.includes('coach')) return 'coach';
  return 'delegate';
}

export function PanelListaDeBuenaFe({
  torneoId,
  equipoId,
  integrantes,
  minJugadores,
  maxJugadores,
  cerrada,
}: Props) {
  const huboConfirmacionPrevia = integrantes.some((i) => i.rolHabilitado !== null);
  const [seleccionados, setSeleccionados] = useState<Set<string>>(
    () =>
      new Set(
        integrantes
          .filter((i) =>
            huboConfirmacionPrevia ? i.rolHabilitado !== null : !i.yaHabilitadoEnOtroEquipo,
          )
          .map((i) => i.perfilId),
      ),
  );
  /**
   * El número de camiseta por perfil, como texto porque el campo puede
   * estar a medio escribir —y un `''` no es un `0`—. Arranca con lo que
   * haya quedado de una confirmación anterior.
   *
   * **Por qué hacía falta.** La columna existe desde el esquema
   * original, `confirmarPlantel` la acepta y dos pantallas la muestran,
   * pero ninguna la pedía nunca: era dato muerto, siempre nulo. Y el
   * número es con lo que trabaja el árbitro — en la planilla anota "el
   * 7", no "Martínez".
   */
  const [numeros, setNumeros] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      integrantes
        .filter((i) => i.numeroCamiseta !== null)
        .map((i) => [i.perfilId, String(i.numeroCamiseta)]),
    ),
  );
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{
    advertenciaMinimoNoAlcanzado: boolean;
    pendientes: Array<{ perfilId: string; nombreVisible: string }>;
  } | null>(null);

  function alternar(perfilId: string) {
    setResultado(null);
    setSeleccionados((actuales) => {
      const siguiente = new Set(actuales);
      if (siguiente.has(perfilId)) siguiente.delete(perfilId);
      else siguiente.add(perfilId);
      return siguiente;
    });
  }

  const cantidadJugadores = integrantes.filter(
    (i) => seleccionados.has(i.perfilId) && inferirRolEnTorneo(i.rolesEquipo) === 'player',
  ).length;
  // DT y delegados también van a la lista, pero no ocupan cupo de
  // jugadores: se cuentan aparte. Decía "0 habilitados" con el capitán
  // tildado —el capitán sin rol de jugador entra como delegado—, y eso se
  // leía como que no había nadie.
  const cantidadSinCupo = seleccionados.size - cantidadJugadores;

  async function confirmar() {
    if (enviando || seleccionados.size === 0) return;
    setEnviando(true);
    setError(null);
    setResultado(null);

    try {
      const respuesta = await fetch('/api/inscripciones/confirmar-plantel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          torneoId,
          equipoId,
          integrantes: integrantes
            .filter((i) => seleccionados.has(i.perfilId))
            .map((i) => {
              const numero = Number(numeros[i.perfilId]);
              return {
                perfilId: i.perfilId,
                rolEnTorneo: inferirRolEnTorneo(i.rolesEquipo),
                // Sólo si es un número usable: el esquema pide un
                // entero positivo, y mandar `0` o `NaN` por un campo
                // vacío sería un rechazo del servidor por algo que la
                // persona no escribió.
                ...(Number.isInteger(numero) && numero > 0 ? { numeroCamiseta: numero } : {}),
              };
            }),
        }),
      });
      const cuerpo = await respuesta.json();
      if (!respuesta.ok || !cuerpo.ok) {
        setError(cuerpo?.error?.mensaje ?? 'No pudimos confirmar la lista. Probá de nuevo.');
        return;
      }
      setResultado({
        advertenciaMinimoNoAlcanzado: cuerpo.data.advertenciaMinimoNoAlcanzado,
        pendientes: cuerpo.data.pendientes,
      });
    } catch {
      setError('No pudimos conectar. Probá de nuevo.');
    } finally {
      setEnviando(false);
    }
  }

  if (cerrada) {
    return (
      <p className={styles.avisoCerrada}>
        Este torneo ya cerró las incorporaciones a la lista de buena fe.
      </p>
    );
  }

  return (
    <div>
      <div className={styles.filaContador}>
        <span>
          {cantidadJugadores} {cantidadJugadores === 1 ? 'jugador' : 'jugadores'}
          {cantidadSinCupo > 0 && ` · ${cantidadSinCupo} más sin cupo (DT o delegado)`}
        </span>
        {maxJugadores !== null && <span>máx. {maxJugadores} jugadores</span>}
      </div>

      {error && <p className={styles.errorChico}>{error}</p>}
      {resultado && (
        <div className={styles.avisoExito}>
          <p>Lista confirmada.</p>
          {resultado.advertenciaMinimoNoAlcanzado && minJugadores !== null && (
            <p className={styles.avisoChico}>
              No llegás al mínimo de {minJugadores} jugadores que pide este torneo.
            </p>
          )}
          {resultado.pendientes.length > 0 && (
            <p className={styles.avisoChico}>
              Sin responder todavía: {resultado.pendientes.map((p) => p.nombreVisible).join(', ')}.
            </p>
          )}
        </div>
      )}

      <div className={styles.lista}>
        {integrantes.map((integrante) => {
          const seleccionado = seleccionados.has(integrante.perfilId);
          const bloqueado = integrante.yaHabilitadoEnOtroEquipo;
          return (
            <label
              key={integrante.perfilId}
              className={bloqueado ? styles.filaIntegranteBloqueada : styles.filaIntegrante}
            >
              <input
                type="checkbox"
                checked={seleccionado && !bloqueado}
                disabled={bloqueado || enviando}
                onChange={() => alternar(integrante.perfilId)}
              />
              {/* Antes del escudo: en la planilla el número va primero,
                  y buscar por número es lo que hace el árbitro. */}
              <input
                type="number"
                inputMode="numeric"
                min={1}
                className={styles.numeroCamiseta}
                placeholder="#"
                aria-label={`Número de camiseta de ${integrante.nombreVisible}`}
                value={numeros[integrante.perfilId] ?? ''}
                disabled={bloqueado || enviando}
                onChange={(evento) =>
                  setNumeros((actuales) => ({
                    ...actuales,
                    [integrante.perfilId]: evento.target.value,
                  }))
                }
                // Dentro de un `<label>`: sin esto, escribir en el campo
                // alterna el checkbox de la fila.
                onClick={(evento) => evento.preventDefault()}
              />
              <Escudo src={null} nombre={integrante.nombreVisible} tamano={32} />
              <div className={styles.datosIntegrante}>
                <span className={styles.nombreIntegrante}>{integrante.nombreVisible}</span>
                {bloqueado ? (
                  <span className={styles.avisoBloqueado}>
                    Ya está en otro equipo de este torneo
                  </span>
                ) : (
                  <span className={styles.rolIntegrante}>
                    {integrante.rolesEquipo.map((rol) => (
                      <Badge key={rol} campo="integranteEquipo.rolEquipo" valor={rol} />
                    ))}
                  </span>
                )}
              </div>
            </label>
          );
        })}
      </div>

      <button
        type="button"
        className={styles.botonPrincipal}
        onClick={confirmar}
        disabled={enviando || seleccionados.size === 0}
        aria-describedby={seleccionados.size === 0 ? 'motivo-lista' : undefined}
      >
        {enviando ? 'Confirmando…' : 'Confirmar lista'}
      </button>
      <MotivoDeshabilitado
        id="motivo-lista"
        motivo={seleccionados.size === 0 ? 'Tildá al menos a una persona del plantel.' : null}
      />
    </div>
  );
}
