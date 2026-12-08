import { ZONA_HORARIA } from '@/lib/zonaHoraria';

const FORMATO_DIA_Y_HORA = new Intl.DateTimeFormat('es-AR', {
  timeZone: ZONA_HORARIA,
  hourCycle: 'h23',
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * "dom 13/12 15:00". Armado por partes: el formato de `es-AR` pone
 * "13-12," y depende de la versión de ICU del servidor.
 */
function diaYHora(iso: string): string {
  const partes = Object.fromEntries(
    FORMATO_DIA_Y_HORA.formatToParts(new Date(iso)).map((parte) => [parte.type, parte.value]),
  );
  return `${partes.weekday} ${partes.day}/${partes.month} ${partes.hour}:${partes.minute}`;
}

/**
 * "Fecha 3 · dom 13/12 15:00 · Cancha 2": lo que el árbitro mira para
 * saber cuál es su partido. Sin día ni cancha, sólo la fecha del fixture.
 */
export function cuandoYDonde(partido: {
  numeroFecha: number;
  fechaHoraProgramada: string | null;
  sedeNombre: string | null;
}): string {
  return [
    `Fecha ${partido.numeroFecha}`,
    partido.fechaHoraProgramada ? diaYHora(partido.fechaHoraProgramada) : null,
    partido.sedeNombre,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Primero los programados, del más próximo al más lejano —el que se
 * está jugando ahora queda arriba—; después los sin día, por fecha del
 * fixture. Así el árbitro no busca: su partido es el primero.
 */
export function ordenarParaCargar<
  T extends { numeroFecha: number; fechaHoraProgramada: string | null },
>(partidos: T[]): T[] {
  return [...partidos].sort((a, b) => {
    if (a.fechaHoraProgramada && b.fechaHoraProgramada) {
      return a.fechaHoraProgramada.localeCompare(b.fechaHoraProgramada);
    }
    if (a.fechaHoraProgramada) return -1;
    if (b.fechaHoraProgramada) return 1;
    return a.numeroFecha - b.numeroFecha;
  });
}
