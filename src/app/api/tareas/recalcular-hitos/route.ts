import type { NextRequest } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { comoRespuestaHttp } from '@/lib/respuesta';
import { recalcularHitosPendientes } from '@/services/hitos/recalcularHitos';
import { verificarSecretoDeTarea } from '../_autenticacion';

/**
 * El recálculo diario de hitos (gamificación, etapa 3). Completa los
 * hitos históricos y lo que un evento se haya perdido, sin avisar a
 * nadie. Lo agenda la migración `hitos`, a las 4:40 UTC: después del
 * score, para no pisarse.
 */

export const maxDuration = 60;

const MINUTOS_DE_CORRIDA = 2;
const MILISEGUNDOS_PARA_VACIAR = 2_000;

export async function POST(request: NextRequest) {
  return comoRespuestaHttp(async () => {
    verificarSecretoDeTarea(request);

    try {
      const resumen = await Sentry.withMonitor(
        'recalcular-hitos',
        () => recalcularHitosPendientes(),
        {
          schedule: { type: 'crontab', value: '40 4 * * *' },
          timezone: 'UTC',
          checkinMargin: 10,
          maxRuntime: MINUTOS_DE_CORRIDA,
        },
      );

      if (resumen.fallidos.length > 0) {
        Sentry.captureMessage('El recálculo de hitos falló para algunos', {
          level: 'warning',
          extra: { ...resumen, fallidos: resumen.fallidos.slice(0, 10) },
        });
      }
      return resumen;
    } finally {
      await Sentry.flush(MILISEGUNDOS_PARA_VACIAR);
    }
  });
}
