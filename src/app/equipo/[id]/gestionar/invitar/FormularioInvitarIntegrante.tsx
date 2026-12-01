'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAvisos } from '@/components/avisos/Avisos';
import styles from './pagina.module.css';
import { MotivoDeshabilitado, motivoPorFaltantes } from '@/components/MotivoDeshabilitado';
import { BuscadorDePersonas, type PersonaBuscada } from '@/components/BuscadorDePersonas';
import { buscarEnApi } from '@/components/buscarEnApi';

interface Props {
  equipoId: string;
}

const ROLES = [
  { valor: 'player', etiqueta: 'Jugador' },
  { valor: 'coach', etiqueta: 'DT' },
  { valor: 'delegate', etiqueta: 'Delegado' },
];

/**
 * UC-11 — cliente de `POST /api/equipos/invitar`. Un rol por invitación
 * (el backend acepta varios a la vez, pero invitar dos veces a la misma
 * persona es idempotente — reenvía el acceso en vez de duplicar — así
 * que sumar un segundo rol después es solo invitar de nuevo).
 *
 * **Dos caminos, y el primero es el que evita el daño.** Buscar a quien
 * ya tiene perfil y elegirlo, o cargar un nombre nuevo. Antes sólo
 * existía lo segundo: cada invitación por nombre levantaba un perfil
 * sin reclamar, y la misma persona terminaba con dos — el historial
 * partido en dos, un año después, sin forma simple de volver a unirlo.
 * El aviso de nombre parecido (D-98b) era la única pista, y es un
 * aviso: no impide nada. Ahora es la red por si el buscador no se usó.
 *
 * Elegir del buscador no invita solo, a diferencia de la pantalla de
 * administradores: acá falta el rol, que es parte de la invitación y
 * no tiene default razonable.
 */
export function FormularioInvitarIntegrante({ equipoId }: Props) {
  const router = useRouter();
  const avisos = useAvisos();
  const [nombreVisible, setNombreVisible] = useState('');
  const [perfilElegido, setPerfilElegido] = useState<PersonaBuscada | null>(null);
  const [rol, setRol] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const motivoDeshabilitado = motivoPorFaltantes([
    ...(perfilElegido === null && nombreVisible.trim() === '' ? ['la persona'] : []),
    ...(rol === '' ? ['el rol'] : []),
  ]);

  /**
   * `useCallback` porque el buscador la tiene como dependencia: una
   * función nueva en cada render reiniciaría la búsqueda en curso.
   */
  const buscarPerfiles = useCallback(
    async (texto: string, signal: AbortSignal) => {
      const perfiles = await buscarEnApi<{
        perfilId: string;
        nombreVisible: string;
        detalle: string | null;
      }>(
        `/api/equipos/buscar-perfiles?equipoId=${encodeURIComponent(
          equipoId,
        )}&texto=${encodeURIComponent(texto)}`,
        'perfiles',
        signal,
        'No pudimos buscar. Probá de nuevo.',
      );
      return perfiles.map((perfil) => ({
        id: perfil.perfilId,
        nombre: perfil.nombreVisible,
        detalle: perfil.detalle,
      }));
    },
    [equipoId],
  );
  const formularioValido = motivoDeshabilitado === null;

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!formularioValido) return;
    setEnviando(true);
    setAviso(null);
    const enCurso = avisos.cargando('Enviando invitación…');

    try {
      const respuesta = await fetch('/api/equipos/invitar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // `perfilId` o `nombreVisible`, nunca los dos: es lo que pide
        // el esquema de `invitarIntegrante`, y la diferencia entre
        // sumar a quien ya existe y crear a alguien nuevo.
        body: JSON.stringify(
          perfilElegido
            ? { equipoId, roles: [rol], perfilId: perfilElegido.id }
            : { equipoId, roles: [rol], nombreVisible },
        ),
      });
      const cuerpo = await respuesta.json();
      if (!respuesta.ok || !cuerpo.ok) {
        avisos.error(cuerpo?.error?.mensaje ?? 'No pudimos enviar la invitación.', enCurso);
        setEnviando(false);
        return;
      }
      if (cuerpo.data?.advertenciaNombreDuplicado) {
        // Esta advertencia se queda en la pantalla a propósito: no es
        // una confirmación de que algo salió bien, es algo que hay que
        // mirar antes de seguir, y un aviso que se va solo la perdería.
        avisos.cerrar(enCurso);
        setAviso('Ya había un perfil con ese nombre — revisá que no sea la misma persona.');
        setEnviando(false);
        return;
      }
      avisos.exito('Invitación enviada', enCurso);
      router.push(`/equipo/${equipoId}/gestionar`);
    } catch {
      avisos.error('No pudimos conectar. Probá de nuevo.', enCurso);
      setEnviando(false);
    }
  }

  return (
    <form className={styles.formulario} onSubmit={enviar}>
      {aviso && <p className={styles.avisoChico}>{aviso}</p>}

      {perfilElegido ? (
        <div className={styles.campo}>
          <label id="elegido-label">Persona</label>
          <p className={styles.elegido} aria-labelledby="elegido-label">
            <strong>{perfilElegido.nombre}</strong>
            {perfilElegido.detalle && (
              <span className={styles.ayuda}> {perfilElegido.detalle}</span>
            )}
          </p>
          <button
            type="button"
            className={styles.enlaceChico}
            onClick={() => setPerfilElegido(null)}
          >
            Elegir a otra persona
          </button>
        </div>
      ) : (
        <>
          <div className={styles.campo}>
            <label htmlFor="buscar-perfil">Buscá a la persona</label>
            <BuscadorDePersonas
              id="buscar-perfil"
              buscar={buscarPerfiles}
              alElegir={setPerfilElegido}
              mensajeSinResultados="Nadie con ese nombre tiene perfil todavía — cargalo acá abajo."
              deshabilitado={enviando}
            />
          </div>

          <div className={styles.campo}>
            <label htmlFor="nombreVisible">¿No está? Cargala por nombre</label>
            <input
              id="nombreVisible"
              type="text"
              placeholder="Nombre y apellido"
              value={nombreVisible}
              onChange={(evento) => setNombreVisible(evento.target.value)}
            />
            <p className={styles.ayuda}>
              Si todavía no tiene cuenta, igual queda cargado en el equipo — lo puede reclamar
              apenas se registre.
            </p>
          </div>
        </>
      )}

      <div className={styles.campo}>
        <label id="rol-label">Rol</label>
        <div className={styles.segmentado} role="radiogroup" aria-labelledby="rol-label">
          {ROLES.map((opcion) => (
            <button
              key={opcion.valor}
              type="button"
              role="radio"
              aria-checked={rol === opcion.valor}
              className={`${styles.segmentoBoton} ${
                rol === opcion.valor ? styles.segmentoBotonActivo : ''
              }`}
              onClick={() => setRol(opcion.valor)}
            >
              {opcion.etiqueta}
            </button>
          ))}
        </div>
      </div>

      <button
        type="submit"
        className={styles.boton}
        disabled={enviando || !formularioValido}
        aria-describedby={motivoDeshabilitado ? 'motivo-invitar' : undefined}
      >
        {enviando ? 'Invitando…' : 'Enviar invitación'}
      </button>
      <MotivoDeshabilitado id="motivo-invitar" motivo={motivoDeshabilitado} />
    </form>
  );
}
