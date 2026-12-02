import { describe, expect, it } from 'vitest';
import { CODIGOS_ERROR, crearError, esErrorDeAplicacion, type CodigoError } from './errores';

describe('CODIGOS_ERROR', () => {
  const codigos = Object.keys(CODIGOS_ERROR) as CodigoError[];

  it('tiene los 6 códigos transversales y los de negocio de `10`, sección 8, más los que sumó el backlog', () => {
    // Los 24 originales de `10`, sección 8, más CUPO_MENOR_A_INSCRIPTOS
    // (T9): el catálogo original no preveía la regla de que el cupo de
    // un torneo no puede bajarse por debajo de los equipos ya
    // aprobados (`06`, A-04/D-68), así que no tenía un código para eso.
    // Más PERFIL_YA_RECLAMADO (T18) y RESULTADO_NO_CONFIRMABLE (T26):
    // mismo motivo, una regla que el catálogo original no anticipaba.
    // Más INTEGRANTE_NO_ACTIVO_EN_EL_PLANTEL (revisión 15, D-98): sí
    // está en el catálogo de `10`, sección 8, agregado en esa revisión.
    // Más CREDENCIALES_INVALIDAS: el ingreso con contraseña necesita
    // distinguir "no coinciden" de los códigos transversales existentes.
    // Más CORREO_YA_REGISTRADO: el registro inmediato (revisión del
    // paquete de diseño, `FLOWS.md` Flujo 1) crea la cuenta al toque con
    // el Admin API, que sí informa si el correo ya existe.
    // Más FASE_CON_RESULTADOS_SIN_CONFIRMAR (revisión 16, `06` D-101):
    // cerrar una fase para generar la siguiente exige resultados
    // confirmed, regla que un torneo relámpago hace visible pero que
    // siempre fue correcta.
    // Más DIVISION_DUPLICADA (revisión 17, `06` D-104): dos divisiones
    // del mismo certamen no pueden llevar la misma etiqueta.
    // Más CUENTA_NO_CONFIRMADA: reportado en vivo, pedir sumarse a un
    // equipo, crear un equipo o crear un torneo exigen la cuenta
    // confirmada.
    // Más SECRETO_DE_TAREA_NO_CONFIGURADO: una tarea programada que
    // llega sin que el despliegue tenga el secreto cargado no es un
    // problema de permisos, y confundirla con uno manda a buscar el
    // arreglo al lado equivocado.
    // Más SIN_ORGANIZACION: crear un torneo exige una organización
    // propia, y antes se creaba sola con un nombre de arranque que nadie
    // eligió.
    // Más los cuatro de T29 (objetar un resultado):
    // RESULTADO_NO_OBJETABLE, OBJECION_YA_ABIERTA, OBJECION_NO_ABIERTA y
    // RESULTADO_CON_OBJECION_ABIERTA — este último frena que un capitán
    // recargue por encima de una objeción que todavía nadie resolvió.
    // Más SOLO_ORGANIZADOR_CARGA_RESULTADOS: la regla por torneo
    // (D-07b) que antes nadie leía. No es SIN_PERMISO porque no le
    // falta un rol a nadie — en el torneo de al lado, el mismo capitán
    // con el mismo rol sí carga.
    // Más TORNEO_YA_TIENE_EQUIPOS: volver a borrador es sólo antes de
    // que se anote nadie, y el mensaje nombra las salidas que sí hay.
    // Más RESULTADO_YA_CARGADO: un equipo no recarga un partido que ya
    // tiene resultado — confirma u objeta (T29); corregir es del
    // organizador (T15).
    // Más LLAVE_EMPATADA_SIN_DEFINICION: en eliminación directa un
    // empate sin penales deja la ronda siguiente sin poder armarse.
    expect(codigos).toHaveLength(42);
  });

  it.each(codigos)(
    '%s tiene un mensaje en español, sin el nombre del código ni snake_case',
    (codigo) => {
      const { mensaje, httpStatus } = CODIGOS_ERROR[codigo];
      expect(mensaje.length).toBeGreaterThan(0);
      expect(httpStatus).toBeGreaterThanOrEqual(400);
      expect(mensaje.toUpperCase()).not.toContain(codigo);
      expect(mensaje).not.toMatch(/[a-z]+_[a-z]+/); // vocabulario tipo `torneo_id`
    },
  );
});

describe('crearError', () => {
  it('arma un ErrorDeAplicacion con el httpStatus y el mensaje del código', () => {
    const error = crearError('SIN_PERMISO');
    expect(esErrorDeAplicacion(error)).toBe(true);
    expect(error.codigo).toBe('SIN_PERMISO');
    expect(error.httpStatus).toBe(403);
    expect(error.message).toBe(CODIGOS_ERROR.SIN_PERMISO.mensaje);
  });

  it('conserva el detalle para que la ruta se lo pase a la interfaz', () => {
    const detalle = [{ campo: 'nombre', problema: 'Falta' }];
    const error = crearError('DATOS_INVALIDOS', detalle);
    expect(error.detalle).toEqual(detalle);
  });
});

describe('esErrorDeAplicacion', () => {
  it('distingue un ErrorDeAplicacion de un error no controlado', () => {
    expect(esErrorDeAplicacion(crearError('NO_ENCONTRADO'))).toBe(true);
    expect(esErrorDeAplicacion(new Error('boom'))).toBe(false);
    expect(esErrorDeAplicacion('boom')).toBe(false);
  });
});
