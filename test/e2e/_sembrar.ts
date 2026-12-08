import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { obtenerPool } from '@/db/cliente';
import { cargarResultado } from '@/services/competencia/cargarResultado';
import { confirmarPlantel } from '@/services/inscripciones/confirmarPlantel';
import { asignarColaborador } from '@/services/organizadores/asignarColaborador';
import { invitarIntegrante } from '@/services/equipos/invitarIntegrante';
import { responderInvitacion } from '@/services/equipos/responderInvitacion';
import {
  crearTorneoDePrueba,
  crearUsuarioDePrueba,
  inscribirEquipos,
  generarYConfirmarFixture,
} from '../integracion/_escenarios';

/**
 * T27 — El escenario que recorre la suite de punta a punta.
 *
 * Se arma llamando a los **servicios reales** contra Postgres real, con
 * los mismos ayudantes que ya usa la suite de integración: un torneo
 * sembrado con `INSERT`s a mano podría quedar en un estado que el
 * producto nunca produce, y entonces las pruebas pasarían sobre algo
 * que no existe.
 *
 * Los ids se dejan en un archivo que las pruebas leen: no hay forma de
 * pasarle valores a un `spec` de Playwright desde el setup, y
 * adivinarlos con consultas desde cada prueba sería repetir el armado.
 */

export const ARCHIVO_ESCENARIO = join(process.cwd(), 'test/e2e/.escenario.json');

export interface EscenarioSembrado {
  /** Torneo en curso, con fixture confirmado, cuatro equipos y un resultado cargado. */
  torneoId: string;
  torneoNombre: string;
  organizacionId: string;
  organizacionNombre: string;
  ciudadNombre: string;
  equipoIds: string[];
  equipoNombres: string[];
  /** El partido que quedó con resultado cargado, 3 a 1. */
  partidoConResultadoId: string;
  /** El equipo que capitanea `usuarios.capitanId`. */
  equipoDelCapitanId: string;
  /** Un partido de ese equipo que **todavía espera resultado**: es el que el capitán carga. */
  partidoSinResultadoId: string;
  /** El capitán del equipo local de ese partido: tiene historial con goles (UC-38). */
  perfilConHistorialId: string;
  perfilConHistorialNombre: string;
  /**
   * Los `usuario_id` de las cuentas del escenario, para las pruebas con
   * sesión (`_sesion.ts`). Son el `sub` que viaja en la cookie: el
   * producto resuelve el resto —perfil, roles, permisos— como siempre.
   */
  usuarios: {
    /** Titular de la organización: ve la gestión entera del torneo. */
    titularId: string;
    /** Capitán del equipo local: carga el resultado de su partido. */
    capitanId: string;
    /** Asignado como colaborador del torneo: Fixture y Resultados, nada más. */
    colaboradorId: string;
    /** Sin ningún vínculo: la cuenta contra la que se prueba que algo NO se puede. */
    ajenoId: string;
    /**
     * Con una invitación **pendiente** al equipo del capitán: es lo que
     * abre `/equipo/[id]/invitacion` (UC-12). Cuenta aparte para no
     * cambiarle el vínculo a ninguna de las otras.
     */
    invitadoId: string;
  };
}

export async function sembrarEscenario(): Promise<EscenarioSembrado> {
  const pool = obtenerPool();

  const escenario = await crearTorneoDePrueba({ formato: 'league', cupoEquipos: 8 });

  // D-51: un torneo de organización sin verificar nace `unlisted` y no
  // entra al descubrimiento. Para poder probar la búsqueda hace falta
  // que esté verificada — es lo único que se escribe a mano, porque
  // verificarla de verdad pasa por un correo y acá no hay proveedor.
  await pool.query(`UPDATE organizacion SET nivel_verificacion = 'basic' WHERE id = $1`, [
    escenario.organizacionId,
  ]);
  await pool.query(`UPDATE torneo SET visibilidad = 'public' WHERE id = $1`, [escenario.torneoId]);

  const equipos = await inscribirEquipos(escenario, 4);
  await generarYConfirmarFixture(escenario);

  // Un resultado cargado, porque sin ninguno la tabla de posiciones no
  // tiene filas: `posicion` se llena a medida que llegan los
  // resultados, no al confirmar el fixture. Sin esto la pantalla de
  // tabla mostraría su estado vacío y no habría nada que verificar.
  const { rows: primerPartido } = await pool.query<{
    id: string;
    version: number;
    equipo_local_id: string;
  }>(
    `SELECT id, version, equipo_local_id FROM partido
     WHERE torneo_id = $1 ORDER BY numero_fecha ASC, id ASC LIMIT 1`,
    [escenario.torneoId],
  );

  // El capitán del equipo local se anota en la lista de buena fe, hace
  // los tres goles, se lleva una amarilla y es el jugador del partido:
  // con eso su perfil tiene historial (UC-38) y números que mostrar.
  const local = equipos.find((equipo) => equipo.equipoId === primerPartido[0]!.equipo_local_id)!;
  await confirmarPlantel(
    {
      torneoId: escenario.torneoId,
      equipoId: local.equipoId,
      integrantes: [{ perfilId: local.capitan.perfilId, rolEnTorneo: 'player' }],
    },
    local.capitan.contexto,
  );

  await cargarResultado(
    {
      partidoId: primerPartido[0]!.id,
      version: primerPartido[0]!.version,
      golesLocal: 3,
      golesVisitante: 1,
      eventos: [
        ...[0, 1, 2].map(() => ({
          perfilId: local.capitan.perfilId,
          equipoId: local.equipoId,
          tipoEvento: 'goal' as const,
        })),
        // Una amarilla, para que el perfil tenga tarjetas que mostrar.
        {
          perfilId: local.capitan.perfilId,
          equipoId: local.equipoId,
          tipoEvento: 'yellow_card' as const,
        },
      ],
      // Y elegido jugador del partido: los números del perfil lo cuentan.
      jugadorDelPartidoPerfilId: local.capitan.perfilId,
      // Y la alineación (UC-38): con esto el partido muestra quiénes
      // jugaron y el historial del jugador cuenta un partido.
      alineaciones: [{ perfilId: local.capitan.perfilId, equipoId: local.equipoId }],
    },
    escenario.titular.contexto,
  );

  const { rows: perfilLocal } = await pool.query<{ nombre_visible: string }>(
    'SELECT nombre_visible FROM perfil_deportivo WHERE id = $1',
    [local.capitan.perfilId],
  );

  const { rows: torneo } = await pool.query<{ nombre: string; ciudad: string }>(
    `SELECT t.nombre, c.nombre AS ciudad
     FROM torneo t JOIN ciudad c ON c.id = t.ciudad_id
     WHERE t.id = $1`,
    [escenario.torneoId],
  );
  const { rows: organizacion } = await pool.query<{ nombre: string }>(
    'SELECT nombre FROM organizacion WHERE id = $1',
    [escenario.organizacionId],
  );
  const { rows: nombresEquipos } = await pool.query<{ id: string; nombre: string }>(
    'SELECT id, nombre FROM equipo WHERE id = ANY($1::uuid[]) ORDER BY nombre',
    [equipos.map((equipo) => equipo.equipoId)],
  );

  // Una cuenta de colaborador y una ajena, para probar que la gestión
  // abre distinto según quién mire (`06`, D-32).
  const colaborador = await crearUsuarioDePrueba('Planillero de punta a punta');
  await asignarColaborador(
    { torneoId: escenario.torneoId, usuarioId: colaborador.usuarioId },
    escenario.titular.contexto,
  );
  const ajeno = await crearUsuarioDePrueba('Alguien sin vínculo');

  // El titular también juega. No es un capricho del escenario: en el
  // fútbol amateur quien organiza el torneo suele jugarlo, y sobre todo
  // **es la única cuenta que ve el chip de modo** —se ofrece sólo a
  // quien tiene los dos roles—. Sin esto, `/inicio` le rebota al panel
  // (organiza y no juega) y las pruebas del chip pasarían a probar la
  // pantalla equivocada.
  const { rows: perfilTitular } = await pool.query<{ id: string }>(
    'SELECT id FROM perfil_deportivo WHERE usuario_id = $1',
    [escenario.titular.usuarioId],
  );
  await invitarIntegrante(
    { equipoId: local.equipoId, roles: ['player'], perfilId: perfilTitular[0]!.id },
    local.capitan.contexto,
  );
  await responderInvitacion(
    { equipoId: local.equipoId, aceptar: true },
    escenario.titular.contexto,
  );

  const invitado = await crearUsuarioDePrueba('Invitada sin responder');
  await invitarIntegrante(
    { equipoId: local.equipoId, roles: ['player'], perfilId: invitado.perfilId },
    local.capitan.contexto,
  );

  // Un partido del equipo del capitán que todavía espera resultado: es
  // el que prueba el formulario de carga del capitán (`06`, D-07b).
  const { rows: pendiente } = await pool.query<{ id: string }>(
    // Los tres estados que esperan resultado (`lib/marcador.ts`): recién
    // confirmado el fixture los partidos nacen `unscheduled`, no
    // `scheduled`, así que filtrar por uno solo dejaba esto vacío.
    `SELECT id FROM partido
     WHERE torneo_id = $1 AND estado IN ('unscheduled', 'scheduled', 'postponed')
       AND (equipo_local_id = $2 OR equipo_visitante_id = $2)
     ORDER BY numero_fecha ASC, id ASC LIMIT 1`,
    [escenario.torneoId, local.equipoId],
  );

  const sembrado: EscenarioSembrado = {
    torneoId: escenario.torneoId,
    torneoNombre: torneo[0]!.nombre,
    organizacionId: escenario.organizacionId,
    organizacionNombre: organizacion[0]!.nombre,
    ciudadNombre: torneo[0]!.ciudad,
    equipoIds: nombresEquipos.map((fila) => fila.id),
    equipoNombres: nombresEquipos.map((fila) => fila.nombre),
    partidoConResultadoId: primerPartido[0]!.id,
    equipoDelCapitanId: local.equipoId,
    partidoSinResultadoId: pendiente[0]!.id,
    perfilConHistorialId: local.capitan.perfilId,
    perfilConHistorialNombre: perfilLocal[0]!.nombre_visible,
    usuarios: {
      titularId: escenario.titular.usuarioId,
      capitanId: local.capitan.usuarioId,
      colaboradorId: colaborador.usuarioId,
      ajenoId: ajeno.usuarioId,
      invitadoId: invitado.usuarioId,
    },
  };

  writeFileSync(ARCHIVO_ESCENARIO, JSON.stringify(sembrado, null, 2));
  return sembrado;
}
