import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { construirContexto } from '@/lib/contexto';
import { conNombreProducto } from '@/lib/nombreProducto';
import { FormularioReglamentoInicial } from './FormularioReglamentoInicial';
import styles from '@/app/ingresar/pagina.module.css';
import { CabeceraDeTarea } from '@/components/CabeceraDeTarea';
import { rutaDeIngreso } from '@/lib/volverTrasIngresar';

export const metadata: Metadata = { title: conNombreProducto('Reglamento') };

/**
 * UC-16/UC-51 — Segundo paso del alta de torneo (Flujo 3 del paquete de
 * diseño): reglamento opcional, texto y/o PDF. Se puede omitir — el
 * torneo sigue en `draft` de cualquier forma hasta que se publica en el
 * paso siguiente.
 */
export default async function PaginaReglamentoInicial({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const contexto = await construirContexto();
  if (!contexto.usuarioId) redirect(rutaDeIngreso(`/torneo/${id}/crear/reglamento`));

  return (
    <main className={styles.pagina}>
      <div className={styles.tarjeta}>
        <CabeceraDeTarea
          volverA={`/torneo/${id}/gestionar`}
          contexto="Crear torneo · opcional"
          titulo="Reglamento"
          descripcion="Es el texto contra el que se resuelve cualquier disputa. Cada cambio queda versionado."
        />
        <FormularioReglamentoInicial torneoId={id} />
      </div>
    </main>
  );
}
