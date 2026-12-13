'use client';

import { useEffect, useRef, useState } from 'react';
import type { Map as MapaLeaflet, Marker } from 'leaflet';
// Arriba y no dentro del efecto: la hoja de Leaflet viaja en el mismo
// trozo que este componente, que ya se carga sólo al abrir el mapa.
import 'leaflet/dist/leaflet.css';
import styles from './MapaParaMarcar.module.css';

export interface Punto {
  latitud: number;
  longitud: number;
}

interface Props {
  /** Dónde abrir el mapa cuando todavía no hay pin. */
  centro: Punto | null;
  marcador: Punto | null;
  onMarcar: (punto: Punto) => void;
}

/** Centro aproximado del país, para abrir en algún lado si no hay ciudad. */
const ARGENTINA: Punto = { latitud: -38.4, longitud: -63.6 };
const ZOOM_CIUDAD = 14;
const ZOOM_PAIS = 4;
const ZOOM_PUNTO = 17;

/**
 * Marcar la cancha en el mapa, para las que el buscador no encuentra.
 *
 * **Por qué hace falta.** El autocompletado va contra Nominatim
 * (OpenStreetMap) y encuentra bien calles con altura, pero los
 * complejos de barrio y las canchas de fútbol 5 no están cargados en
 * OSM: "cancha de futbol 5 Rosario" devuelve cero y va a seguir
 * devolviendo cero. El organizador sí sabe dónde queda. Esto le deja
 * decirlo con el dedo.
 *
 * **Leaflet se carga recién cuando se abre el mapa.** Es la única
 * dependencia pesada del proyecto; importarla arriba la metería en el
 * bundle de dos formularios que casi siempre se usan sin abrir el mapa.
 * Por eso el `import()` adentro del efecto, y por eso el componente no
 * se renderiza hasta que lo piden.
 *
 * Los mosaicos son los de OpenStreetMap, con su atribución, que su
 * política exige mostrar.
 */
export function MapaParaMarcar({ centro, marcador, onMarcar }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaLeaflet | null>(null);
  const pin = useRef<Marker | null>(null);
  const alMarcar = useRef(onMarcar);
  const [error, setError] = useState<string | null>(null);

  // La función la rehace el padre en cada render; guardarla en una ref
  // evita rearmar el mapa entero por eso.
  useEffect(() => {
    alMarcar.current = onMarcar;
  }, [onMarcar]);

  useEffect(() => {
    let vivo = true;
    let mapaLocal: MapaLeaflet | null = null;

    void (async () => {
      try {
        const L = (await import('leaflet')).default;
        if (!vivo || !contenedor.current || mapa.current) return;

        const inicial = marcador ?? centro ?? ARGENTINA;
        const zoom = marcador ? ZOOM_PUNTO : centro ? ZOOM_CIUDAD : ZOOM_PAIS;

        mapaLocal = L.map(contenedor.current).setView([inicial.latitud, inicial.longitud], zoom);
        mapa.current = mapaLocal;

        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '© colaboradores de OpenStreetMap',
        }).addTo(mapaLocal);

        /**
         * El icono por defecto de Leaflet apunta a imágenes relativas a
         * su CSS, que el empaquetado de Next no reescribe: sin esto el
         * pin se ve como un cuadrado roto. Uno dibujado acá no depende
         * de ningún archivo.
         */
        const icono = L.divIcon({
          className: styles.pin,
          html: '<span aria-hidden="true"></span>',
          iconSize: [24, 24],
          iconAnchor: [12, 24],
        });

        function poner(latitud: number, longitud: number) {
          if (!mapaLocal) return;
          if (pin.current) pin.current.setLatLng([latitud, longitud]);
          else pin.current = L.marker([latitud, longitud], { icon: icono }).addTo(mapaLocal);
          alMarcar.current({ latitud, longitud });
        }

        if (marcador) poner(marcador.latitud, marcador.longitud);
        mapaLocal.on('click', (evento) => poner(evento.latlng.lat, evento.latlng.lng));
      } catch {
        if (vivo) setError('No pudimos cargar el mapa. Podés escribir la dirección a mano.');
      }
    })();

    return () => {
      vivo = false;
      mapaLocal?.remove();
      mapa.current = null;
      pin.current = null;
    };
    // A propósito una sola vez: mover el centro después reencuadraría el
    // mapa mientras la persona lo está usando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) return <p className={styles.estado}>{error}</p>;

  return (
    <div className={styles.envoltorio}>
      <div ref={contenedor} className={styles.mapa} data-testid="mapa-para-marcar" />
      <p className={styles.ayuda}>Tocá el mapa donde está la cancha.</p>
    </div>
  );
}
