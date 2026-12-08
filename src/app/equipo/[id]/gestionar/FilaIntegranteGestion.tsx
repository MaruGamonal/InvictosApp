'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/Badge';
import { useAvisos } from '@/components/avisos/Avisos';
import { Escudo } from '@/components/Escudo';
import styles from './pagina.module.css';

interface Props {
  equipoId: string;
  perfilId: string;
  nombreVisible: string;
  fotoUrl: string | null;
  rolesEquipo: Array<'captain' | 'delegate' | 'player' | 'coach'>;
  esUnoMismo: boolean;
  /** Designar roles sigue siendo del capitán. */
  esCapitanViewer: boolean;
  /** Sacar a otra persona del plantel: capitán o delegado. */
  puedeQuitarIntegrantes: boolean;
}

const ROLES_DESIGNABLES: Array<{
  rol: 'captain' | 'delegate' | 'coach' | 'player';
  etiqueta: string;
  confirmar?: string;
}> = [
  {
    rol: 'captain',
    etiqueta: 'Pasar la capitanía',
    confirmar: '¿Pasarle la capitanía a esta persona? Vos dejás de tenerla.',
  },
  { rol: 'delegate', etiqueta: 'Pasar a delegado/a' },
  { rol: 'coach', etiqueta: 'Hacer DT' },
  { rol: 'player', etiqueta: 'Sumar como jugador/a' },
];

const QUITAR: Record<'delegate' | 'coach' | 'player', string> = {
  delegate: 'Quitar como delegado',
  coach: 'Quitar como DT',
  player: 'Quitar como jugador',
};

/** Fila de plantel en la gestión del equipo: badges de rol con quitar en línea, o "Dejar equipo" sobre uno mismo. */
export function FilaIntegranteGestion({
  equipoId,
  perfilId,
  nombreVisible,
  fotoUrl,
  rolesEquipo,
  esUnoMismo,
  esCapitanViewer,
  puedeQuitarIntegrantes,
}: Props) {
  const router = useRouter();
  const [enviando, setEnviando] = useState<string | null>(null);
  const avisos = useAvisos();
  const [masOpciones, setMasOpciones] = useState(false);
  const esCapitan = rolesEquipo.includes('captain');

  async function llamar(clave: string, url: string, body: object, mensajeExito: string) {
    setEnviando(clave);
    const enCurso = avisos.cargando('Guardando…');
    try {
      const respuesta = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const cuerpo = await respuesta.json();
      if (!respuesta.ok || !cuerpo.ok) {
        avisos.error(cuerpo?.error?.mensaje ?? 'No pudimos guardar los cambios.', enCurso);
        setEnviando(null);
        return;
      }
      avisos.exito(mensajeExito, enCurso);
      router.refresh();
    } catch {
      avisos.error('No pudimos conectar. Probá de nuevo.', enCurso);
      setEnviando(null);
    }
  }

  function designar(rol: 'captain' | 'delegate' | 'coach' | 'player', confirmar?: string) {
    if (enviando) return;
    if (confirmar && !window.confirm(confirmar)) return;
    llamar(
      `${rol}:asignar`,
      '/api/equipos/cambiar-rol',
      { equipoId, perfilId, rol, accion: 'asignar' },
      'Rol actualizado',
    );
  }

  function quitarRol(rol: 'delegate' | 'coach' | 'player') {
    if (enviando) return;
    llamar(
      `${rol}:quitar`,
      '/api/equipos/cambiar-rol',
      { equipoId, perfilId, rol, accion: 'quitar' },
      'Rol actualizado',
    );
  }

  function quitarDelPlantel() {
    if (enviando) return;
    if (!window.confirm(`¿Quitar a ${nombreVisible} del plantel?`)) return;
    llamar(
      'fuera',
      '/api/equipos/quitar-integrante',
      { equipoId, perfilId },
      `${nombreVisible} ya no está en el plantel`,
    );
  }

  const rolesFaltantes = ROLES_DESIGNABLES.filter((opcion) => !rolesEquipo.includes(opcion.rol));
  // "Jugador" se puede sacar sólo si le queda otro rol: si es el único,
  // sacarlo es sacarlo del equipo, y eso es "Quitar del plantel".
  const rolesQuitables = rolesEquipo.filter(
    (rol): rol is 'delegate' | 'coach' | 'player' =>
      rol === 'delegate' || rol === 'coach' || (rol === 'player' && rolesEquipo.length > 1),
  );
  // El capitán no se cambia sus propios roles de gestión, pero sí puede
  // anotarse o borrarse como jugador: es la forma de entrar a la lista
  // de buena fe con goles y tarjetas.
  const yoComoJugador = esUnoMismo && esCapitanViewer;
  /**
   * Sacar a alguien del plantel: capitán o delegado, y no al capitán
   * —ése se va designando reemplazo (`CAPITAN_SIN_REEMPLAZO`)—.
   *
   * Sobre la propia fila no hay ×: irse del equipo es `PanelDejarEquipo`,
   * al pie de la pantalla, con el texto a la vista. La × en la fila
   * propia decía "Dejar el equipo" sólo en el `title`, y era la única
   * acción que un jugador tenía acá; reportado en vivo.
   */
  const puedeQuitarRapido = !esUnoMismo && puedeQuitarIntegrantes && !esCapitan;

  return (
    <div className={styles.filaIntegrante}>
      <div className={styles.filaIntegranteCabecera}>
        <Escudo src={fotoUrl} nombre={nombreVisible} tamano={40} />
        <div className={styles.filaIntegranteInfo}>
          <span className={styles.nombreIntegrante}>
            {nombreVisible}
            {esUnoMismo && ' (vos)'}
          </span>
          <div className={styles.filaBadgesRol}>
            {rolesEquipo.map((rol) => (
              <Badge key={rol} campo="integranteEquipo.rolEquipo" valor={rol} />
            ))}
          </div>
        </div>
        {puedeQuitarRapido && (
          <button
            type="button"
            className={styles.botonQuitarFila}
            title={`Quitar a ${nombreVisible} del plantel`}
            aria-label={`Quitar a ${nombreVisible} del plantel`}
            onClick={quitarDelPlantel}
            disabled={enviando !== null}
          >
            ×
          </button>
        )}
      </div>

      {yoComoJugador && (
        <button
          type="button"
          className={styles.botonSecundarioChico}
          onClick={() =>
            rolesEquipo.includes('player') ? quitarRol('player') : designar('player')
          }
          disabled={enviando !== null}
        >
          {enviando?.startsWith('player:')
            ? 'Aplicando…'
            : rolesEquipo.includes('player')
              ? 'Dejar de jugar (sigo como capitán)'
              : 'Sumarme como jugador/a'}
        </button>
      )}

      {!esUnoMismo && esCapitanViewer && (
        <>
          <button
            type="button"
            className={styles.enlaceChico}
            onClick={() => setMasOpciones((valor) => !valor)}
          >
            {masOpciones ? 'Ocultar opciones' : 'Más opciones'}
          </button>
          {masOpciones && (
            <div className={styles.filaBotonesRol}>
              {rolesFaltantes.map((opcion) => (
                <button
                  key={opcion.rol}
                  type="button"
                  className={styles.botonSecundarioChico}
                  onClick={() => designar(opcion.rol, opcion.confirmar)}
                  disabled={enviando !== null}
                >
                  {enviando === `${opcion.rol}:asignar` ? 'Aplicando…' : opcion.etiqueta}
                </button>
              ))}
              {rolesQuitables.map((rol) => (
                <button
                  key={rol}
                  type="button"
                  className={styles.botonSecundarioChico}
                  onClick={() => quitarRol(rol)}
                  disabled={enviando !== null}
                >
                  {enviando === `${rol}:quitar` ? 'Aplicando…' : QUITAR[rol]}
                </button>
              ))}
              {esCapitan && (
                <button
                  type="button"
                  className={styles.botonPeligroChico}
                  onClick={quitarDelPlantel}
                  disabled={enviando !== null}
                >
                  {enviando === 'fuera' ? 'Quitando…' : 'Quitar del plantel'}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
