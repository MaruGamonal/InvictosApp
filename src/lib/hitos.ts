/**
 * Hitos de jugadores y equipos (gamificación, etapa 3). El catálogo y
 * el cálculo viven acá, puros: `recalcularHitos.ts` junta los hechos de
 * la base y le pregunta a estas funciones qué hitos corresponden.
 *
 * Un hito es un hecho con fecha —"10 goles", "primer triunfo"—, no un
 * puntaje: no compara personas (D-10b) ni arma rankings (D-36b). Solo
 * premia cosas buenas: no hay hito por tarjetas, ni se anuncia que algo
 * se perdió.
 */

export const TIPOS_DE_HITO = [
  'primer_gol',
  'goles_10',
  'goles_25',
  'goles_50',
  'hat_trick',
  'figura_3',
  'partidos_10',
  'partidos_50',
  'partidos_100',
  'campeon',
  'primer_partido',
  'primer_triunfo',
  'primer_torneo_terminado',
  'torneos_5',
] as const;
export type TipoDeHito = (typeof TIPOS_DE_HITO)[number];

/** El dibujo de la insignia: cuatro familias alcanzan para distinguirlas. */
export type IconoDeHito = 'pelota' | 'estrella' | 'copa' | 'cancha';

interface DefinicionDeHito {
  /** El nombre de la insignia: "10 goles". */
  nombre: string;
  icono: IconoDeHito;
  /** El aviso a la persona: "Llegaste a 10 goles". */
  avisoJugador?: string;
  /** El aviso a quienes integran el equipo; `{equipo}` es el nombre. */
  avisoEquipo?: string;
  /** Cuál se avisa cuando un mismo partido da varios: el más alto gana. */
  prioridad: number;
}

export const CATALOGO_DE_HITOS: Record<TipoDeHito, DefinicionDeHito> = {
  primer_gol: {
    nombre: 'Primer gol',
    icono: 'pelota',
    avisoJugador: 'Hiciste tu primer gol',
    prioridad: 3,
  },
  goles_10: {
    nombre: '10 goles',
    icono: 'pelota',
    avisoJugador: 'Llegaste a 10 goles',
    prioridad: 5,
  },
  goles_25: {
    nombre: '25 goles',
    icono: 'pelota',
    avisoJugador: 'Llegaste a 25 goles',
    prioridad: 7,
  },
  goles_50: {
    nombre: '50 goles',
    icono: 'pelota',
    avisoJugador: 'Llegaste a 50 goles',
    prioridad: 9,
  },
  hat_trick: {
    nombre: 'Hat-trick',
    icono: 'pelota',
    avisoJugador: 'Hiciste un hat-trick',
    prioridad: 6,
  },
  figura_3: {
    nombre: '3 veces figura',
    icono: 'estrella',
    avisoJugador: 'Fuiste jugador del partido 3 veces',
    prioridad: 4,
  },
  partidos_10: {
    nombre: '10 partidos',
    icono: 'cancha',
    avisoJugador: 'Jugaste 10 partidos',
    prioridad: 2,
  },
  partidos_50: {
    nombre: '50 partidos',
    icono: 'cancha',
    avisoJugador: 'Jugaste 50 partidos',
    prioridad: 6,
  },
  partidos_100: {
    nombre: '100 partidos',
    icono: 'cancha',
    avisoJugador: 'Jugaste 100 partidos',
    prioridad: 8,
  },
  campeon: {
    nombre: 'Campeón',
    icono: 'copa',
    avisoJugador: 'Saliste campeón',
    avisoEquipo: '{equipo} salió campeón',
    prioridad: 10,
  },
  primer_partido: {
    nombre: 'Primer partido',
    icono: 'cancha',
    avisoEquipo: '{equipo} jugó su primer partido',
    prioridad: 1,
  },
  primer_triunfo: {
    nombre: 'Primer triunfo',
    icono: 'estrella',
    avisoEquipo: '{equipo} ganó su primer partido',
    prioridad: 4,
  },
  primer_torneo_terminado: {
    nombre: 'Primer torneo terminado',
    icono: 'copa',
    avisoEquipo: '{equipo} terminó su primer torneo',
    prioridad: 5,
  },
  torneos_5: {
    nombre: '5 torneos',
    icono: 'copa',
    avisoEquipo: '{equipo} terminó 5 torneos',
    prioridad: 7,
  },
};

/** Umbrales de goles y partidos (propuesta de gamificación, decisión abierta). */
const HITOS_DE_GOLES: Array<[number, TipoDeHito]> = [
  [1, 'primer_gol'],
  [10, 'goles_10'],
  [25, 'goles_25'],
  [50, 'goles_50'],
];
const HITOS_DE_PARTIDOS: Array<[number, TipoDeHito]> = [
  [10, 'partidos_10'],
  [50, 'partidos_50'],
  [100, 'partidos_100'],
];
const GOLES_DE_UN_HAT_TRICK = 3;
const VECES_FIGURA = 3;
const TORNEOS_PARA_HITO = 5;

export interface HitoCalculado {
  tipo: TipoDeHito;
  /** Identidad dentro del dueño: `goles_10`, `hat_trick:<partido>`, `campeon:<torneo>`. */
  clave: string;
  partidoId: string | null;
  torneoId: string | null;
  fecha: string;
}

/** Un partido confirmado, desde el lado del jugador. Ordenados del más viejo al más nuevo. */
export interface PartidoDelJugador {
  partidoId: string;
  torneoId: string;
  fecha: string;
  goles: number;
  fueFigura: boolean;
}

export interface CampeonatoGanado {
  torneoId: string;
  fecha: string;
}

function hitoDePartido(
  tipo: TipoDeHito,
  p: { partidoId: string; torneoId: string; fecha: string },
  repetible = false,
): HitoCalculado {
  return {
    tipo,
    clave: repetible ? `${tipo}:${p.partidoId}` : tipo,
    partidoId: p.partidoId,
    torneoId: p.torneoId,
    fecha: p.fecha,
  };
}

function hitoDeCampeon(c: CampeonatoGanado): HitoCalculado {
  return {
    tipo: 'campeon',
    clave: `campeon:${c.torneoId}`,
    partidoId: null,
    torneoId: c.torneoId,
    fecha: c.fecha,
  };
}

/**
 * Los hitos de un jugador. Cada umbral se da con el partido que lo
 * cruzó: el gol número 10 es de ese partido, no del último.
 *
 * @param partidos del más viejo al más nuevo; solo resultados confirmados.
 */
export function calcularHitosDeJugador(
  partidos: PartidoDelJugador[],
  campeonatos: CampeonatoGanado[],
): HitoCalculado[] {
  const hitos: HitoCalculado[] = [];
  let goles = 0;
  let figuras = 0;
  let jugados = 0;

  for (const p of partidos) {
    const golesAntes = goles;
    goles += p.goles;
    jugados += 1;
    if (p.fueFigura) figuras += 1;

    for (const [umbral, tipo] of HITOS_DE_GOLES) {
      if (golesAntes < umbral && goles >= umbral) hitos.push(hitoDePartido(tipo, p));
    }
    for (const [umbral, tipo] of HITOS_DE_PARTIDOS) {
      if (jugados === umbral) hitos.push(hitoDePartido(tipo, p));
    }
    if (p.goles >= GOLES_DE_UN_HAT_TRICK) hitos.push(hitoDePartido('hat_trick', p, true));
    if (p.fueFigura && figuras === VECES_FIGURA) hitos.push(hitoDePartido('figura_3', p));
  }

  for (const c of campeonatos) hitos.push(hitoDeCampeon(c));
  return hitos;
}

/** Un partido confirmado, desde el lado del equipo. Del más viejo al más nuevo. */
export interface PartidoDelEquipo {
  partidoId: string;
  torneoId: string;
  fecha: string;
  golesPropios: number;
  golesRival: number;
}

export interface TorneoTerminado {
  torneoId: string;
  fecha: string;
  fueCampeon: boolean;
}

/**
 * Los hitos de un equipo.
 *
 * @param partidos del más viejo al más nuevo; solo resultados confirmados.
 * @param torneos los terminados, del más viejo al más nuevo.
 */
export function calcularHitosDeEquipo(
  partidos: PartidoDelEquipo[],
  torneos: TorneoTerminado[],
): HitoCalculado[] {
  const hitos: HitoCalculado[] = [];
  const primero = partidos[0];
  if (primero) hitos.push(hitoDePartido('primer_partido', primero));
  const primerTriunfo = partidos.find((p) => p.golesPropios > p.golesRival);
  if (primerTriunfo) hitos.push(hitoDePartido('primer_triunfo', primerTriunfo));

  torneos.forEach((t, indice) => {
    const deTorneo = {
      tipo: 'primer_torneo_terminado' as TipoDeHito,
      partidoId: null,
      torneoId: t.torneoId,
      fecha: t.fecha,
    };
    if (indice === 0) hitos.push({ ...deTorneo, clave: 'primer_torneo_terminado' });
    if (indice === TORNEOS_PARA_HITO - 1)
      hitos.push({ ...deTorneo, tipo: 'torneos_5', clave: 'torneos_5' });
    if (t.fueCampeon) hitos.push(hitoDeCampeon(t));
  });
  return hitos;
}

export interface HitoGuardado {
  id: string;
  clave: string;
}

/**
 * Qué cambia entre lo guardado y lo que corresponde ahora: lo nuevo se
 * agrega, lo que ya no corresponde se borra. Un hito que sigue valiendo
 * pero cambió de partido (porque se corrigió uno anterior) se rehace.
 */
export function diferenciaDeHitos(
  guardados: Array<HitoGuardado & { partidoId: string | null; torneoId: string | null }>,
  calculados: HitoCalculado[],
): { agregar: HitoCalculado[]; borrar: string[] } {
  const porClave = new Map(guardados.map((g) => [g.clave, g]));
  const agregar: HitoCalculado[] = [];
  const quedan = new Set<string>();
  for (const c of calculados) {
    const g = porClave.get(c.clave);
    if (g && g.partidoId === c.partidoId && g.torneoId === c.torneoId) {
      quedan.add(g.id);
      continue;
    }
    agregar.push(c);
  }
  const borrar = guardados.filter((g) => !quedan.has(g.id)).map((g) => g.id);
  return { agregar, borrar };
}

/** El más importante de varios hitos nuevos: es el que se avisa. */
export function hitoMasImportante<T extends { tipo: TipoDeHito }>(hitos: T[]): T | null {
  let mejor: T | null = null;
  for (const h of hitos) {
    if (!mejor || CATALOGO_DE_HITOS[h.tipo].prioridad > CATALOGO_DE_HITOS[mejor.tipo].prioridad)
      mejor = h;
  }
  return mejor;
}

/** El texto del aviso: "Llegaste a 10 goles" o "Los Pibes salió campeón". */
export function textoDelAviso(tipo: TipoDeHito, equipoNombre: string | null): string {
  const def = CATALOGO_DE_HITOS[tipo];
  if (equipoNombre && def.avisoEquipo) return def.avisoEquipo.replace('{equipo}', equipoNombre);
  return def.avisoJugador ?? def.nombre;
}
