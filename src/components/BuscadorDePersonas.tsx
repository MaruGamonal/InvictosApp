'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './BuscadorDePersonas.module.css';

export interface PersonaBuscada {
  id: string;
  nombre: string;
  /** Lo que distingue a dos homónimos. Cada buscador decide qué poner. */
  detalle: string | null;
}

export interface BuscadorDePersonasProps {
  /** Para que el `<label>` de quien lo usa apunte al campo. */
  id: string;
  /**
   * Cómo buscar. Lo trae quien lo usa porque lo que cambia entre un
   * buscador y otro no es la pantalla sino de dónde salen los
   * resultados y qué se puede mostrar de cada persona — y eso último
   * es una decisión de privacidad que se toma en el servidor, no acá.
   */
  buscar: (texto: string, signal: AbortSignal) => Promise<PersonaBuscada[]>;
  alElegir: (persona: PersonaBuscada) => void;
  /** Sin resultados hay que decir qué hacer, no sólo que no hay nadie. */
  mensajeSinResultados: string;
  marcaDeAgua?: string;
  deshabilitado?: boolean;
}

const LARGO_MINIMO = 3;
/** Lo que se espera a que deje de teclear antes de preguntar. */
const ESPERA_MS = 300;

/**
 * Buscar a una persona y elegirla de una lista, en vez de escribir de
 * memoria un dato exacto que si se erra no da error.
 *
 * Lo usan los dos lugares donde se suma gente: administradores de la
 * organización y plantel del equipo. Comparten la mecánica —esperar a
 * que deje de teclear, cancelar lo anterior, el mínimo de letras— y no
 * comparten qué se muestra de cada persona, que depende de quién puede
 * ver qué y lo resuelve cada servicio.
 *
 * **Cancela el pedido anterior al seguir tecleando.** Sin eso, dos
 * respuestas en camino pueden llegar en el orden equivocado y la lista
 * terminar mostrando los resultados de lo que se escribió antes.
 */
export function BuscadorDePersonas({
  id,
  buscar,
  alElegir,
  mensajeSinResultados,
  marcaDeAgua,
  deshabilitado,
}: BuscadorDePersonasProps) {
  const [texto, setTexto] = useState('');
  const [personas, setPersonas] = useState<PersonaBuscada[] | null>(null);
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
        const encontradas = await buscar(consulta, control.signal);
        if (control.signal.aborted) return;
        setPersonas(encontradas);
      } catch (fallo) {
        // Abortado al seguir tecleando: no es un error, es la búsqueda
        // anterior que ya no interesa.
        if (control.signal.aborted) return;
        setPersonas(null);
        setError(fallo instanceof Error ? fallo.message : 'No pudimos buscar. Probá de nuevo.');
      } finally {
        if (!control.signal.aborted) setBuscando(false);
      }
    }, ESPERA_MS);

    return () => clearTimeout(temporizador);
  }, [texto, buscar]);

  useEffect(() => () => enCurso.current?.abort(), []);

  return (
    <>
      <input
        id={id}
        type="search"
        autoComplete="off"
        placeholder={marcaDeAgua ?? 'Nombre o apellido'}
        value={texto}
        disabled={deshabilitado}
        onChange={(evento) => setTexto(evento.target.value)}
      />

      {buscando && <p className={styles.estado}>Buscando…</p>}
      {error && <p className={styles.estado}>{error}</p>}

      {personas?.length === 0 && !buscando && (
        <p className={styles.estado}>{mensajeSinResultados}</p>
      )}

      {personas && personas.length > 0 && (
        <ul className={styles.resultados}>
          {personas.map((persona) => (
            <li key={persona.id}>
              <button
                type="button"
                className={styles.opcion}
                onClick={() => alElegir(persona)}
                disabled={deshabilitado}
              >
                <span className={styles.nombre}>{persona.nombre}</span>
                {persona.detalle && <span className={styles.detalle}>{persona.detalle}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
