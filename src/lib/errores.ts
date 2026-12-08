/**
 * Módulo central de errores (`10`, sección 8). Ningún servicio inventa
 * códigos sueltos: todo error de negocio se lanza con `crearError`, y la
 * capa de rutas (`src/app/`) es la única que traduce esto a HTTP.
 *
 * El `mensaje` es el texto que ve la persona: español rioplatense,
 * accionable, sin el nombre del código ni vocabulario del modelo de datos
 * (`08`, sección 8). El `codigo` es para el código y nunca se muestra crudo.
 */

export const CODIGOS_ERROR = {
  // Transversales (`10`, 8.1)
  NO_AUTENTICADO: {
    httpStatus: 401,
    mensaje: 'Necesitás iniciar sesión para hacer esto.',
  },
  SIN_PERMISO: {
    httpStatus: 403,
    mensaje: 'No tenés permiso para hacer esto.',
  },
  NO_ENCONTRADO: {
    httpStatus: 404,
    mensaje:
      'No encontramos lo que buscás. Puede que ya no esté disponible o que el enlace esté mal.',
  },
  DATOS_INVALIDOS: {
    httpStatus: 400,
    mensaje: 'Hay datos que faltan o que no tienen el formato esperado.',
  },
  CONFLICTO_DE_VERSION: {
    httpStatus: 409,
    mensaje: 'Alguien más actualizó esto mientras lo estabas editando. Recargá y probá de nuevo.',
  },
  ERROR_INTERNO: {
    httpStatus: 500,
    mensaje: 'Algo salió mal de nuestro lado. Probá de nuevo en un momento.',
  },
  CREDENCIALES_INVALIDAS: {
    httpStatus: 401,
    mensaje: 'Ese correo o esa contraseña no coinciden.',
  },
  CORREO_YA_REGISTRADO: {
    httpStatus: 409,
    mensaje: 'Ese correo ya tiene una cuenta. Iniciá sesión en cambio.',
  },

  // De negocio (`10`, 8.2)
  DATOS_MINIMOS_INCOMPLETOS: {
    httpStatus: 400,
    mensaje: 'Para publicar el torneo todavía falta completar algunos datos.',
  },
  ORGANIZACION_NO_VERIFICADA: {
    httpStatus: 409,
    mensaje:
      'Para que este torneo aparezca en las búsquedas, primero tenés que verificar tu organización confirmando tu correo.',
  },
  LIMITE_TORNEOS_PUBLICADOS: {
    httpStatus: 409,
    mensaje:
      'Mientras tu organización no esté verificada, podés tener un solo torneo publicado a la vez.',
  },
  INSCRIPCIONES_CERRADAS: {
    httpStatus: 409,
    mensaje: 'Este torneo ya no está recibiendo inscripciones.',
  },
  CUPO_COMPLETO: {
    httpStatus: 409,
    mensaje: 'Este torneo ya completó su cupo de equipos.',
  },
  REGLAMENTO_NO_ACEPTADO: {
    httpStatus: 400,
    mensaje: 'Para inscribirte tenés que aceptar el reglamento del torneo.',
  },
  EXCEDE_MAXIMO_PLANTEL: {
    httpStatus: 409,
    mensaje: 'La lista supera la cantidad máxima de jugadores que permite este torneo.',
  },
  INTEGRANTE_NO_ACTIVO_EN_EL_PLANTEL: {
    httpStatus: 409,
    mensaje: 'Esta persona todavía no aceptó sumarse al plantel, así que no se la puede habilitar.',
  },
  JUGADOR_YA_HABILITADO_EN_EL_TORNEO: {
    httpStatus: 409,
    mensaje: 'Este jugador ya está habilitado en otro equipo de este mismo torneo.',
  },
  INSCRIPCIONES_ABIERTAS: {
    httpStatus: 409,
    mensaje: 'No podés generar el fixture mientras las inscripciones sigan abiertas.',
  },
  FIXTURE_CON_PARTIDOS_JUGADOS: {
    httpStatus: 409,
    mensaje: 'Ya hay partidos jugados en este torneo: regenerar el fixture los afectaría.',
  },
  TORNEO_NO_EN_CURSO: {
    httpStatus: 409,
    mensaje: 'Este torneo no está en curso, así que todavía no se pueden cargar resultados.',
  },
  TORNEO_YA_EMPEZADO: {
    httpStatus: 409,
    mensaje: 'No podés cambiar el formato de un torneo que ya tiene partidos jugados.',
  },
  CUPO_MENOR_A_INSCRIPTOS: {
    httpStatus: 409,
    mensaje: 'No podés bajar el cupo por debajo de la cantidad de equipos ya aprobados.',
  },
  DIVISION_DUPLICADA: {
    httpStatus: 409,
    mensaje: 'Ya existe una división con esa etiqueta en este certamen.',
  },
  CUENTA_NO_CONFIRMADA: {
    httpStatus: 403,
    mensaje:
      'Confirmá tu cuenta para hacer esto — revisá tu correo o pedí que te reenviemos el enlace.',
  },
  /**
   * No es un problema de quien llama: es el despliegue el que no tiene
   * cargado el secreto de las tareas programadas. Va aparte de
   * `SIN_PERMISO` porque son dos fallas con arreglos opuestos —
   * "el secreto no coincide" se corrige donde se guarda el valor;
   * "no hay secreto" se corrige cargando la variable en el hosting y
   * volviendo a desplegar. Sin esta distinción, las dos se ven iguales
   * desde afuera y la única forma de saber cuál es era adivinar.
   */
  /**
   * Crear un torneo exige una organización propia. Antes se creaba sola
   * con un nombre de arranque ("Torneos de <nombre>"), y eso dejaba
   * organizaciones que nadie eligió tener, con un nombre que después
   * había que descubrir y corregir desde otra pantalla.
   */
  SIN_ORGANIZACION: {
    httpStatus: 409,
    mensaje: 'Para organizar torneos primero tenés que crear tu organización.',
  },
  SECRETO_DE_TAREA_NO_CONFIGURADO: {
    httpStatus: 500,
    mensaje: 'Algo salió mal de nuestro lado. Probá de nuevo en un momento.',
  },
  TRANSICION_NO_PERMITIDA: {
    httpStatus: 409,
    mensaje: 'El torneo no puede pasar a ese estado desde donde está ahora.',
  },
  EQUIPO_EN_TORNEO_EN_CURSO: {
    httpStatus: 409,
    mensaje: 'No podés archivar este equipo mientras compite en un torneo en curso.',
  },
  CAPITAN_SIN_REEMPLAZO: {
    httpStatus: 409,
    mensaje: 'Antes de dejar el equipo, tenés que pasarle la capitanía a otra persona.',
  },
  ROL_TITULAR_NO_GESTIONABLE: {
    httpStatus: 403,
    mensaje: 'No se puede quitar a quien creó la organización.',
  },
  ADMIN_NO_PUEDE_GESTIONAR_ADMINS: {
    httpStatus: 403,
    mensaje: 'Como administrador no podés agregar ni quitar otros administradores.',
  },
  PERFIL_YA_RECLAMADO: {
    httpStatus: 409,
    mensaje: 'Este perfil ya está asociado a una cuenta.',
  },
  RESULTADO_NO_CONFIRMABLE: {
    httpStatus: 409,
    mensaje: 'Este resultado no está en condiciones de confirmarse todavía.',
  },
  RESULTADO_NO_OBJETABLE: {
    httpStatus: 409,
    mensaje: 'Este resultado ya no se puede objetar.',
  },
  OBJECION_YA_ABIERTA: {
    httpStatus: 409,
    mensaje: 'Ya hay una objeción abierta sobre este resultado.',
  },
  OBJECION_NO_ABIERTA: {
    httpStatus: 409,
    mensaje: 'Esta objeción ya está resuelta.',
  },
  RESULTADO_CON_OBJECION_ABIERTA: {
    httpStatus: 409,
    mensaje: 'Este resultado está objetado: lo resuelve el organizador del torneo.',
  },
  /**
   * Un equipo intenta cargar un partido que ya tiene resultado. Si lo
   * cargó el rival, lo que corresponde es confirmarlo u objetarlo (T29);
   * corregirlo es del organizador (T15).
   */
  /**
   * Un partido de eliminación directa no puede terminar empatado sin
   * decir cómo se definió: si no, la ronda siguiente no se puede armar.
   */
  LLAVE_EMPATADA_SIN_DEFINICION: {
    httpStatus: 400,
    mensaje:
      'Es un partido de eliminación y terminó empatado: cargá cómo salieron los penales para saber quién pasa.',
  },
  RESULTADO_YA_CARGADO: {
    httpStatus: 409,
    mensaje:
      'Este partido ya tiene resultado. Si lo cargó el otro equipo, confirmalo u objetalo; si hay que corregirlo, avisale a la organización del torneo.',
  },
  /**
   * `solo_organizador_carga_resultados` (`06`, D-07b). Va aparte de
   * `SIN_PERMISO` porque no es que a esta persona le falte un rol: es
   * una regla de **este** torneo, y en el de al lado la misma persona
   * con el mismo rol sí puede. "No tenés permiso" mandaría a buscar un
   * permiso que no existe.
   */
  /**
   * Volver un torneo a borrador con equipos ya anotados le sacaría el
   * torneo de encima a gente que se inscribió: desde su lado
   * desaparecería sin explicación. El mensaje nombra las dos salidas
   * que sí existen, porque un "no se puede" sin alternativa deja a
   * alguien adivinando.
   */
  TORNEO_YA_TIENE_EQUIPOS: {
    httpStatus: 409,
    mensaje:
      'Ya hay equipos en este torneo, así que no se puede volver a borrador. Podés suspenderlo o cancelarlo.',
  },
  SOLO_ORGANIZADOR_CARGA_RESULTADOS: {
    httpStatus: 403,
    mensaje: 'En este torneo los resultados los carga solamente la organización.',
  },
  FASE_CON_RESULTADOS_SIN_CONFIRMAR: {
    httpStatus: 409,
    mensaje:
      'Hay resultados de esta fase todavía sin confirmar. Confirmalos antes de generar la siguiente.',
  },
} as const;

export type CodigoError = keyof typeof CODIGOS_ERROR;

export class ErrorDeAplicacion extends Error {
  readonly codigo: CodigoError;
  readonly httpStatus: number;
  readonly detalle?: unknown;

  constructor(codigo: CodigoError, detalle?: unknown) {
    super(CODIGOS_ERROR[codigo].mensaje);
    this.name = 'ErrorDeAplicacion';
    this.codigo = codigo;
    this.httpStatus = CODIGOS_ERROR[codigo].httpStatus;
    this.detalle = detalle;
  }
}

/** Todo servicio que necesite fallar de una forma prevista lanza esto. */
export function crearError(codigo: CodigoError, detalle?: unknown): ErrorDeAplicacion {
  return new ErrorDeAplicacion(codigo, detalle);
}

export function esErrorDeAplicacion(error: unknown): error is ErrorDeAplicacion {
  return error instanceof ErrorDeAplicacion;
}
