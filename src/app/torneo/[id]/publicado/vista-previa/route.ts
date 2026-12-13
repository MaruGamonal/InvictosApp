import { dibujarImagenDelTorneo } from '../../(publico)/_imagenParaCompartir';

/**
 * La misma imagen que ven las apps de mensajería al pegar el link, en
 * una dirección fija: la de `opengraph-image` lleva un sufijo que arma
 * Next al compilar y no se puede escribir a mano.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return await dibujarImagenDelTorneo(id);
  } catch {
    return new Response(null, { status: 404 });
  }
}
