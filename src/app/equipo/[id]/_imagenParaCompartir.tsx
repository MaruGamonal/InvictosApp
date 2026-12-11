import { ImageResponse } from 'next/og';
import { obtenerEtiqueta } from '@/lib/etiquetas';
import { CONTEXTO_PUBLICO } from '@/lib/contexto';
import { NOMBRE_PRODUCTO } from '@/lib/nombreProducto';
import { FONDO_IDENTIDAD, PALETA } from '@/lib/paletaDeImagenes';
import {
  TAMANO,
  fuentesDeMarca,
  imagenComoDataUri,
  tamanoDelNombre,
} from '@/lib/imagenesParaCompartir';
import { rachaVisible, textoRacha } from '@/lib/rachaYCaminoAlScore';
import { obtenerEquipoPublico } from '@/services/equipos/obtenerEquipoPublico';

export { TAMANO };

/**
 * La imagen que se ve al pegar el link de un equipo en un grupo. El
 * link del equipo es, sobre todo, una invitación —quien lo abre toca
 * "Sumarme" y queda en el plantel (UC-53)—, así que la tarjeta lo dice:
 * escudo, nombre y "Sumate al plantel". Si el equipo viene invicto
 * desde 3 partidos, la racha reemplaza la cantidad de integrantes:
 * es lo que más ganas da de compartir (M2).
 *
 * Antes la vista previa era el escudo solo, si había, y sin escudo
 * —la mayoría de los equipos nuevos— el link salía sin imagen.
 */
export async function dibujarImagenDelEquipo(id: string): Promise<ImageResponse> {
  const equipo = await obtenerEquipoPublico({ equipoId: id }, CONTEXTO_PUBLICO);
  const [fonts, escudo] = await Promise.all([
    fuentesDeMarca(),
    imagenComoDataUri(equipo.escudoUrl),
  ]);

  const datos = [
    obtenerEtiqueta('torneo.categoriaGenero', equipo.categoriaGenero).etiqueta,
    equipo.ciudad?.nombre,
  ]
    .filter(Boolean)
    .join(' · ');
  const cantidad = equipo.plantel.length;
  const archivado = equipo.estado === 'archived';
  const racha = rachaVisible(equipo.rachaInvicta);

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '64px 72px',
        background: FONDO_IDENTIDAD,
        color: PALETA.blanco,
        fontFamily: 'Barlow',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ width: 22, height: 22, background: PALETA.acento }} />
        <span
          style={{
            fontFamily: 'Barlow Condensed',
            fontSize: 36,
            letterSpacing: 1,
            textTransform: 'uppercase',
          }}
        >
          {NOMBRE_PRODUCTO}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 48 }}>
        {escudo ? (
          // eslint-disable-next-line @next/next/no-img-element -- es el dibujante de next/og, no una página
          <img
            src={escudo}
            alt=""
            width={220}
            height={220}
            style={{ borderRadius: 999, objectFit: 'cover' }}
          />
        ) : (
          // Sin escudo, la inicial: como el `Escudo` de la app.
          <div
            style={{
              width: 220,
              height: 220,
              flexShrink: 0,
              borderRadius: 999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: PALETA.ink800,
              border: `6px solid ${PALETA.acento}`,
              fontFamily: 'Barlow Condensed',
              fontSize: 120,
            }}
          >
            {equipo.nombre.trim().charAt(0).toUpperCase()}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, flex: 1 }}>
          <span
            style={{
              fontFamily: 'Barlow Condensed',
              fontSize: tamanoDelNombre(equipo.nombre),
              lineHeight: 1,
              textTransform: 'uppercase',
              maxHeight: tamanoDelNombre(equipo.nombre) * 3,
              overflow: 'hidden',
            }}
          >
            {equipo.nombre}
          </span>
          {datos && (
            <span style={{ fontSize: 34, color: PALETA.grisClaroSobreOscuro }}>{datos}</span>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
        {!archivado && (
          <span
            style={{
              display: 'flex',
              flexShrink: 0,
              padding: '12px 26px',
              borderRadius: 999,
              background: PALETA.acento,
              color: PALETA.ink900,
              fontSize: 30,
              letterSpacing: 1,
              textTransform: 'uppercase',
            }}
          >
            Sumate al plantel
          </span>
        )}
        <span
          style={{
            fontSize: 28,
            color: racha ? PALETA.blanco : PALETA.grisClaroSobreOscuro,
          }}
        >
          {racha
            ? textoRacha(equipo.rachaInvicta)
            : cantidad === 0
              ? 'Equipo nuevo'
              : `${cantidad} ${cantidad === 1 ? 'integrante' : 'integrantes'} en el plantel`}
        </span>
      </div>
    </div>,
    { ...TAMANO, fonts },
  );
}
