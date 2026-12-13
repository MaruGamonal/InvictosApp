'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { EstadoVacio } from '@/components/EstadoVacio';
import { useInvitacionPorCorreo } from '@/components/useInvitacionPorCorreo';
import { BuscadorDePersonas, type PersonaBuscada } from '@/components/BuscadorDePersonas';
import { buscarEnApi } from '@/components/buscarEnApi';
import { useAvisos } from '@/components/avisos/Avisos';
import { motivoDelFallo } from '@/components/avisos/motivoDelFallo';
import styles from './pagina.module.css';

export interface ColaboradorGestion {
  usuarioId: string;
  nombreVisible: string;
}

export interface PanelColaboradoresProps {
  torneoId: string;
  colaboradores: ColaboradorGestion[];
}

/**
 * **Dos caminos, en el orden en que se usan.** Primero buscar a la
 * persona, que es el caso normal —el planillero del club ya tiene
 * cuenta— y que antes no existía: había que escribir su correo exacto
 * de memoria, y errarle una letra no daba error, creaba una cuenta en
 * una dirección que no es de nadie y la asignación se perdía. Con un
 * árbitro eso se descubre el día del partido. Después, abajo, el
 * correo, que sigue siendo la única forma de sumar a alguien sin
 * cuenta.
 *
 * Elegir del buscador asigna en el acto: ya hubo una decisión —tocar a
 * esa persona en la lista— y pedir una segunda confirmación de lo
 * mismo no agrega nada.
 *
 * El envío por correo es el mismo que el de invitar un administrador,
 * compartido en `useInvitacionPorCorreo`: cambia la ruta de la API y el
 * mensaje de fallo, nada más.
 *
 * UC-52 — Colaboradores de este torneo puntual: solo pueden cargar
 * resultados, programar partidos y registrar no disputados en este
 * torneo — nada más (`06`, D-32). Es una asignación por torneo, no por
 * organización: quitar a alguien de acá no lo saca de otros torneos
 * donde también colabore.
 */
export function PanelColaboradores({ torneoId, colaboradores }: PanelColaboradoresProps) {
  const router = useRouter();
  const avisos = useAvisos();
  const [quitando, setQuitando] = useState<string | null>(null);
  const [asignandoA, setAsignandoA] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const invitacion = useInvitacionPorCorreo({
    url: '/api/torneos/invitar-colaborador',
    datos: { torneoId },
    mensajeDeFallo: 'No pudimos asignar. Probá de nuevo.',
    alLograrlo: () => router.refresh(),
  });

  /**
   * `useCallback` porque el buscador la tiene como dependencia: una
   * función nueva en cada render reiniciaría la búsqueda en curso.
   */
  const buscarPersonas = useCallback(
    async (texto: string, signal: AbortSignal) => {
      const personas = await buscarEnApi<{
        usuarioId: string;
        nombreCompleto: string;
        emailEnmascarado: string;
      }>(
        `/api/torneos/buscar-personas?torneoId=${encodeURIComponent(
          torneoId,
        )}&texto=${encodeURIComponent(texto)}`,
        'personas',
        signal,
        'No pudimos buscar. Probá de nuevo.',
      );
      return personas.map((persona) => ({
        id: persona.usuarioId,
        nombre: persona.nombreCompleto,
        detalle: persona.emailEnmascarado,
      }));
    },
    [torneoId],
  );

  /**
   * Asigna por `usuarioId`, no por correo: la dirección real nunca
   * llegó al navegador y no tiene por qué volver al servidor.
   */
  async function asignarAPersona(persona: PersonaBuscada) {
    setAsignandoA(persona.id);
    setError(null);
    invitacion.limpiarError();
    const enCurso = avisos.cargando(`Asignando a ${persona.nombre}…`);
    try {
      const respuesta = await fetch('/api/torneos/invitar-colaborador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ torneoId, usuarioId: persona.id }),
      });
      if (!respuesta.ok) {
        const cuerpo = await respuesta.json().catch(() => null);
        avisos.error(motivoDelFallo(cuerpo, 'No pudimos asignar. Probá de nuevo.'), enCurso);
        return;
      }
      avisos.exito(`${persona.nombre} ya colabora en este torneo.`, enCurso);
      router.refresh();
    } catch {
      avisos.error('No pudimos conectar. Probá de nuevo.', enCurso);
    } finally {
      setAsignandoA(null);
    }
  }

  async function quitar(usuarioId: string) {
    setQuitando(usuarioId);
    setError(null);
    // El error de la otra acción no tiene por qué seguir ahí: las dos
    // se muestran en el mismo renglón.
    invitacion.limpiarError();
    try {
      const respuesta = await fetch('/api/torneos/quitar-colaborador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ torneoId, usuarioId }),
      });
      const cuerpo = await respuesta.json();
      if (!respuesta.ok || !cuerpo.ok) {
        setError(cuerpo?.error?.mensaje ?? 'No pudimos quitar al colaborador.');
        return;
      }
      router.refresh();
    } catch {
      setError('No pudimos conectar. Probá de nuevo.');
    } finally {
      setQuitando(null);
    }
  }

  return (
    <div className={styles.lista}>
      {/* Dos orígenes, un solo lugar donde se ve: quitar tiene su propio
          estado y el de asignar lo lleva el hook. */}
      {(error ?? invitacion.error) && (
        <p className={styles.errorChico}>{error ?? invitacion.error}</p>
      )}

      {colaboradores.length === 0 ? (
        <EstadoVacio mensaje="Este torneo todavía no tiene colaboradores asignados." />
      ) : (
        colaboradores.map((colaborador) => (
          <div key={colaborador.usuarioId} className={styles.filaIntegranteCabecera}>
            <div className={styles.filaIntegranteInfo}>
              <span className={styles.nombreIntegrante}>{colaborador.nombreVisible}</span>
              {/* El rol va en la fila y no en un párrafo al pie: el
                  alcance —este torneo— ya lo dice el título del
                  acordeón, y qué puede hacer es una etiqueta, no una
                  explicación. */}
              <div className={styles.filaBadgesRol}>
                <span className={styles.rolIntegrante}>Colaborador</span>
              </div>
            </div>
            <button
              type="button"
              className={styles.botonPeligroChico}
              onClick={() => quitar(colaborador.usuarioId)}
              disabled={quitando !== null}
            >
              {quitando === colaborador.usuarioId ? 'Quitando…' : 'Quitar'}
            </button>
          </div>
        ))
      )}

      <div className={styles.formularioChico}>
        <label htmlFor="buscar-colaborador">Buscá a la persona</label>
        <BuscadorDePersonas
          id="buscar-colaborador"
          buscar={buscarPersonas}
          alElegir={asignarAPersona}
          marcaDeAgua="Nombre, apellido o correo"
          mensajeSinResultados="Nadie con ese nombre tiene cuenta todavía — asignala por correo, acá abajo."
          deshabilitado={asignandoA !== null || quitando !== null}
        />
      </div>

      <form
        className={styles.formularioChico}
        onSubmit={(evento) => {
          setError(null);
          return invitacion.enviar(evento);
        }}
      >
        <label htmlFor="correo-colaborador">¿No tiene cuenta? Asignala por correo</label>
        <input
          id="correo-colaborador"
          type="email"
          required
          placeholder="Correo de la persona"
          value={invitacion.email}
          onChange={(evento) => invitacion.cambiarEmail(evento.target.value)}
        />
        {invitacion.pideNombre && (
          <input
            type="text"
            required
            placeholder="Nombre completo"
            aria-label="Nombre completo"
            value={invitacion.nombreCompleto}
            onChange={(evento) => invitacion.cambiarNombreCompleto(evento.target.value)}
          />
        )}
        <button type="submit" disabled={invitacion.enviando || asignandoA !== null}>
          {invitacion.enviando ? 'Asignando…' : 'Asignar colaborador'}
        </button>
      </form>
    </div>
  );
}
