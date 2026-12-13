import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Lo común a las imágenes que se ven al pegar un link en un grupo
 * (`opengraph-image.tsx` del torneo y del equipo).
 */

/** 1200×630: el tamaño que leen las apps de mensajería. */
export const TAMANO = { width: 1200, height: 630 };

/** `next/og` no acepta WOFF2: lee los TTF de `assets/fuentes` (ver su LEEME). */
export async function leerFuente(archivo: string): Promise<Buffer> {
  return readFile(join(process.cwd(), 'assets', 'fuentes', archivo));
}

/** Las dos fuentes de marca, como las pide `ImageResponse`. */
export async function fuentesDeMarca() {
  const [display, texto] = await Promise.all([
    leerFuente('BarlowCondensed-Bold.ttf'),
    leerFuente('Barlow-SemiBold.ttf'),
  ]);
  return [
    { name: 'Barlow Condensed', data: display, weight: 700 as const, style: 'normal' as const },
    { name: 'Barlow', data: texto, weight: 600 as const, style: 'normal' as const },
  ];
}

/**
 * Una imagen subida (escudo, imagen del torneo) como data URI, o null si
 * no se puede usar. Si no baja a tiempo, la tarjeta sale igual sin ella:
 * un link sin vista previa es peor que una vista previa sin foto.
 */
export async function imagenComoDataUri(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(2500) });
    const tipo = respuesta.headers.get('content-type') ?? '';
    // El dibujante sólo entiende PNG y JPEG.
    if (!respuesta.ok || !/^image\/(png|jpe?g)/.test(tipo)) return null;
    const datos = Buffer.from(await respuesta.arrayBuffer());
    return `data:${tipo.split(';')[0]};base64,${datos.toString('base64')}`;
  } catch {
    return null;
  }
}

/** Más chico cuanto más largo: un nombre de 60 letras no entra a 84px. */
export function tamanoDelNombre(nombre: string): number {
  if (nombre.length <= 24) return 92;
  if (nombre.length <= 40) return 76;
  return 60;
}
