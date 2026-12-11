import { notFound } from 'next/navigation';
import { esIdentificador } from '@/lib/validacion';
import { esErrorDeAplicacion } from '@/lib/errores';
import { NOMBRE_PRODUCTO } from '@/lib/nombreProducto';
import { dibujarImagenDelEquipo, TAMANO } from './_imagenParaCompartir';

/** La imagen al compartir el link del equipo (ver `_imagenParaCompartir.tsx`). */
export const alt = `Equipo en ${NOMBRE_PRODUCTO}`;
export const size = TAMANO;
export const contentType = 'image/png';

export default async function Imagen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esIdentificador(id)) notFound();
  try {
    return await dibujarImagenDelEquipo(id);
  } catch (error) {
    if (esErrorDeAplicacion(error) && error.codigo === 'NO_ENCONTRADO') notFound();
    throw error;
  }
}
