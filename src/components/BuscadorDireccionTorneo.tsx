'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import styles from './BuscadorDireccionTorneo.module.css';
import type { Punto } from './MapaParaMarcar';

/**
 * Leaflet pesa, y sólo hace falta si abren el mapa: se carga recién
 * entonces. `ssr: false` porque necesita `window`.
 */
const MapaParaMarcar = dynamic(() => import('./MapaParaMarcar').then((m) => m.MapaParaMarcar), {
  ssr: false,
  loading: () => <p className={styles.estado}>Cargando el mapa…</p>,
});

export interface UbicacionSeleccionada {
  direccion: string;
  latitud: number | null;
  longitud: number | null;
}

interface Props {
  id: string;
  value: string;
  onChange: (ubicacion: UbicacionSeleccionada) => void;
  /**
   * La ciudad ya elegida arriba, en el campo de al lado. Va con la
   * consulta porque es lo que desambigua: "Pellegrini 1500" existe en
   * media Argentina, y sin ciudad Nominatim devolvía la de otra
   * provincia o no devolvía nada.
   */
  ciudad?: string;
}

interface SugerenciaDireccion {
  direccion: string;
  latitud: number;
  longitud: number;
}

const DEMORA_BUSQUEDA_MS = 400;
const LARGO_MINIMO = 3;
/** Lo que se espera antes de reintentar cuando el buscador está ocupado. */
const DEMORA_REINTENTO_MS = 1500;

type Motivo = 'ok' | 'sin_resultados' | 'ocupado' | 'falla';

const MENSAJE: Record<Exclude<Motivo, 'ok'>, string> = {
  sin_resultados: 'No encontramos esa dirección. Podés escribirla igual y guardar.',
  ocupado: 'El buscador está ocupado, probando de nuevo…',
  falla: 'El buscador de direcciones no responde. Podés escribirla igual y guardar.',
};

/**
 * UC-16 — Dirección del torneo, con autocompletar contra Nominatim
 * (OpenStreetMap, gratis — reemplaza al Google Places Autocomplete
 * original: sin presupuesto para Maps). `direccion` con coordenadas
 * reales solo se completa al elegir una sugerencia de la lista; escribir
 * sin elegir ninguna sigue funcionando como texto libre sin coordenadas
 * — la dirección es opcional y nunca bloquea crear el torneo (D-52).
 */
export function BuscadorDireccionTorneo({ id, value, onChange, ciudad }: Props) {
  const [texto, setTexto] = useState(value);
  const [abierto, setAbierto] = useState(false);
  const [sugerencias, setSugerencias] = useState<SugerenciaDireccion[]>([]);
  const [motivo, setMotivo] = useState<Motivo>('sin_resultados');
  const [buscando, setBuscando] = useState(false);
  const [mapaAbierto, setMapaAbierto] = useState(false);
  const [centro, setCentro] = useState<Punto | null>(null);
  /**
   * Si ya se sabe dónde abrir el mapa. Hace falta aparte de `centro`
   * porque el mapa lee el centro **una sola vez, al montarse**: sin
   * esperar, Leaflet terminaba de cargar antes que la geocodificación
   * de la ciudad y el mapa abría en todo el país. Visto abriéndolo: con
   * Rosario elegida, encuadraba Argentina entera.
   */
  const [centroListo, setCentroListo] = useState(false);
  const [marcador, setMarcador] = useState<Punto | null>(null);
  const contenedorRef = useRef<HTMLDivElement>(null);
  const idPanel = useId();

  useEffect(() => {
    function alClickearFuera(evento: MouseEvent) {
      if (contenedorRef.current && !contenedorRef.current.contains(evento.target as Node)) {
        setAbierto(false);
      }
    }
    document.addEventListener('mousedown', alClickearFuera);
    return () => document.removeEventListener('mousedown', alClickearFuera);
  }, []);

  useEffect(() => {
    const termino = texto.trim();
    if (termino.length < LARGO_MINIMO) {
      setSugerencias([]);
      setBuscando(false);
      return;
    }

    let cancelado = false;
    const temporizadores: ReturnType<typeof setTimeout>[] = [];
    setBuscando(true);

    /**
     * El límite de Nominatim es de toda la aplicación —su política pide
     * como mucho un pedido por segundo—, así que "ocupado" es normal y
     * pasajero. Antes llegaba como lista vacía y la pantalla lo llamaba
     * "no existe esa dirección"; ahora espera y vuelve a probar una vez.
     */
    async function buscar(reintento: boolean) {
      const parametros = new URLSearchParams({ q: termino });
      if (ciudad) parametros.set('ciudad', ciudad);
      try {
        const respuesta = await fetch(`/api/geocodificacion/buscar?${parametros}`);
        const cuerpo = respuesta.ok ? await respuesta.json() : null;
        if (cancelado) return;
        const datos = cuerpo?.data as
          { resultados?: SugerenciaDireccion[]; motivo?: Motivo } | undefined;
        const recibido: Motivo = datos?.motivo ?? (respuesta.ok ? 'sin_resultados' : 'falla');

        if (recibido === 'ocupado' && !reintento) {
          temporizadores.push(setTimeout(() => void buscar(true), DEMORA_REINTENTO_MS));
          setMotivo('ocupado');
          return;
        }

        setSugerencias(datos?.resultados ?? []);
        setMotivo(recibido);
        setBuscando(false);
      } catch {
        if (cancelado) return;
        setSugerencias([]);
        setMotivo('falla');
        setBuscando(false);
      }
    }

    temporizadores.push(setTimeout(() => void buscar(false), DEMORA_BUSQUEDA_MS));

    return () => {
      cancelado = true;
      for (const t of temporizadores) clearTimeout(t);
    };
  }, [texto, ciudad]);

  /**
   * Dónde abrir el mapa: en la ciudad elegida. Se pregunta una sola vez,
   * al abrirlo, con la misma ruta de búsqueda — una ciudad sí la
   * encuentra siempre, que es justo lo que no pasa con las canchas.
   */
  useEffect(() => {
    if (!mapaAbierto || !ciudad || centroListo) return;
    let cancelado = false;
    void (async () => {
      try {
        const respuesta = await fetch(
          `/api/geocodificacion/buscar?q=${encodeURIComponent(ciudad)}`,
        );
        const cuerpo = respuesta.ok ? await respuesta.json() : null;
        const primera = cuerpo?.data?.resultados?.[0] as SugerenciaDireccion | undefined;
        if (cancelado) return;
        if (primera) setCentro({ latitud: primera.latitud, longitud: primera.longitud });
      } catch {
        // Sin centro, el mapa abre en el país: se puede navegar igual.
      } finally {
        if (!cancelado) setCentroListo(true);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [mapaAbierto, ciudad, centroListo]);

  /**
   * El pin manda las coordenadas, y si todavía no escribieron nada se
   * pide la calle más cercana para que el torneo no quede con un punto
   * y ningún texto. Si ya había texto, no se pisa: lo que escribió esa
   * persona sabe más que la calle de al lado.
   */
  const marcarEnElMapa = useCallback(
    (punto: Punto) => {
      setMarcador(punto);
      onChange({ direccion: texto, latitud: punto.latitud, longitud: punto.longitud });
      if (texto.trim()) return;
      void (async () => {
        try {
          const respuesta = await fetch(
            `/api/geocodificacion/inversa?lat=${punto.latitud}&lon=${punto.longitud}`,
          );
          const cuerpo = respuesta.ok ? await respuesta.json() : null;
          const direccion = cuerpo?.data?.direccion as string | null | undefined;
          if (direccion) {
            setTexto(direccion);
            onChange({ direccion, latitud: punto.latitud, longitud: punto.longitud });
          }
        } catch {
          // El pin ya vale: las coordenadas se guardaron igual.
        }
      })();
    },
    [onChange, texto],
  );

  function alEscribir(nuevoTexto: string) {
    setTexto(nuevoTexto);
    setAbierto(true);
    onChange({ direccion: nuevoTexto, latitud: null, longitud: null });
  }

  function elegir(sugerencia: SugerenciaDireccion) {
    setTexto(sugerencia.direccion);
    setAbierto(false);
    setSugerencias([]);
    onChange(sugerencia);
  }

  const mostrarPanel = abierto && texto.trim().length >= LARGO_MINIMO;

  return (
    <div className={styles.contenedor} ref={contenedorRef}>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={mostrarPanel}
        aria-controls={idPanel}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="La sede física — distinta de la ciudad"
        value={texto}
        onFocus={() => setAbierto(true)}
        onChange={(evento) => alEscribir(evento.target.value)}
        onKeyDown={(evento) => {
          if (evento.key === 'Escape') setAbierto(false);
        }}
      />
      {mostrarPanel && (
        <div id={idPanel} className={styles.panel} role="listbox">
          {buscando && motivo !== 'ocupado' && <p className={styles.estado}>Buscando…</p>}
          {sugerencias.length === 0 && (buscando ? motivo === 'ocupado' : motivo !== 'ok') && (
            <p className={styles.estado}>{MENSAJE[motivo as Exclude<Motivo, 'ok'>]}</p>
          )}
          {sugerencias.map((sugerencia, indice) => (
            <button
              type="button"
              key={`${sugerencia.latitud}-${sugerencia.longitud}-${indice}`}
              role="option"
              aria-selected={false}
              className={styles.opcion}
              onClick={() => elegir(sugerencia)}
            >
              {sugerencia.direccion}
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        className={styles.enlaceMapa}
        aria-expanded={mapaAbierto}
        onClick={() => setMapaAbierto((abierto) => !abierto)}
      >
        {mapaAbierto ? 'Ocultar el mapa' : '¿No aparece? Marcala en el mapa'}
      </button>

      {mapaAbierto && (
        <div className={styles.mapa}>
          {ciudad && !centroListo ? (
            <p className={styles.estado}>Ubicando {ciudad}…</p>
          ) : (
            <MapaParaMarcar centro={centro} marcador={marcador} onMarcar={marcarEnElMapa} />
          )}
        </div>
      )}
    </div>
  );
}
