'use client';

import { useEffect, useRef, useState } from 'react';
import { motivoDelFallo } from './avisos/motivoDelFallo';
import styles from './BuscadorDePersonas.module.css';

export interface PersonaEncontrada {
  usuarioId: string;
  nombreCompleto: string;
  emailEnmascarado: string;
}

export interface BuscadorDePersonasProps {
  organizacionId: string;
  /** Qué hacer con la persona elegida. */
  alElegir: (persona: PersonaEncontrada) => void;
  /** Para que el `<label>` de quien lo usa apunte al campo. */
  id: string;
  deshabilitado?: boolean;
}

const LARGO_MINIMO = 3;
/** Lo que se espera a que deje de teclear antes de preguntar. */
const ESPERA_MS = 300;

/**
 * Buscar a quién sumar como administrador, por nombre o por el correo
 * exacto.
 *
 * El correo llega tapado del servidor y así se muestra: alcanza para
 * reconocer a quien ya conocés y no para escribirle a un desconocido
 * (`buscarPersonasParaAdministrar`). Lo que se elige es la persona, no
 * su dirección — por eso `alElegir` entrega el `usuarioId`.
 *
 * **Cancela el pedido anterior al seguir tecleando.** Sin eso, dos
 * respuestas en camino pueden llegar en el orden equivocado y la lista
 * terminar mostrando los resultados de lo que se escribió antes.
 */
export function BuscadorDePersonas({
  organizacionId,
  alElegir,
  id,
  deshabilitado,
}: BuscadorDePersonasProps) {
  const [texto, setTexto] = useState('');
  const [personas, setPersonas] = useState<PersonaEncontrada[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enCurso = useRef<AbortController | null>(null);

  useEffect(() => {
    const consulta = texto.trim();
    if (consulta.length < LARGO_MINIMO) {
      enCurso.current?.abort();
      setPersonas(null);
      setBuscando(false);
      setError(null);
      return;
    }

    const temporizador = setTimeout(async () => {
      enCurso.current?.abort();
      const control = new AbortController();
      enCurso.current = control;
      setBuscando(true);
      setError(null);
      try {
        const respuesta = await fetch(
          `/api/organizaciones/buscar-personas?organizacionId=${encodeURIComponent(
            organizacionId,
          )}&texto=${encodeURIComponent(consulta)}`,
          { signal: control.signal },
        );
        const cuerpo = await respuesta.json().catch(() => null);
        if (!respuesta.ok) {
          setPersonas(null);
          setError(motivoDelFallo(cuerpo, 'No pudimos buscar. Probá de nuevo.'));
          return;
        }
        // La envoltura de la API es `{ ok, data }` (`10`, 2.4). Leer mal
        // esta clave no da error: deja la lista vacía y la pantalla
        // dice que no hay nadie, que es la respuesta equivocada más
        // creíble que puede dar un buscador.
        setPersonas(cuerpo?.data?.personas ?? []);
      } catch (fallo) {
        // Abortado al seguir tecleando: no es un error, es la búsqueda
        // anterior que ya no interesa.
        if (fallo instanceof DOMException && fallo.name === 'AbortError') return;
        setPersonas(null);
        setError('No pudimos buscar. Probá de nuevo.');
      } finally {
        if (!control.signal.aborted) setBuscando(false);
      }
    }, ESPERA_MS);

    return () => clearTimeout(temporizador);
  }, [texto, organizacionId]);

  useEffect(() => () => enCurso.current?.abort(), []);

  return (
    <>
      <input
        id={id}
        type="search"
        autoComplete="off"
        placeholder="Nombre, apellido o correo"
        value={texto}
        disabled={deshabilitado}
        onChange={(evento) => setTexto(evento.target.value)}
      />

      {buscando && <p className={styles.estado}>Buscando…</p>}
      {error && <p className={styles.estado}>{error}</p>}

      {personas?.length === 0 && !buscando && (
        <p className={styles.estado}>
          Nadie con ese nombre tiene cuenta todavía — invitala por correo, acá abajo.
        </p>
      )}

      {personas && personas.length > 0 && (
        <ul className={styles.resultados}>
          {personas.map((persona) => (
            <li key={persona.usuarioId}>
              <button
                type="button"
                className={styles.opcion}
                onClick={() => alElegir(persona)}
                disabled={deshabilitado}
              >
                <span className={styles.nombre}>{persona.nombreCompleto}</span>
                <span className={styles.correo}>{persona.emailEnmascarado}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
