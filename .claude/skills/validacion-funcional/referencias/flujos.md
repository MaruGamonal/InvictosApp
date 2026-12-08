# Catálogo de flujos — INVICTA

Todos los flujos que hay que poder recorrer de punta a punta. Los seis
primeros recorridos de `05` sección 4 están completos; el resto son los
flujos que esos recorridos dan por hechos (acceso, equipo de trabajo,
ciclo de vida, bajas, tareas programadas) y que también se rompen.

Cada flujo dice: **actor**, **casos de uso**, **pasos** (pantalla → acción
→ ruta → servicio), **bifurcaciones**, **casos especiales** de `05`
sección 5 que lo tocan, **reglas** que lo gobiernan y **qué verificar**
que no sea obvio. Las rutas y servicios son los de hoy: si la
trazabilidad muestra otros, manda el código y este archivo se actualiza.

Para cada paso aplicar las preguntas de `SKILL.md` 5.1 y el checklist.

---

## F-01 · Visitante — de un link compartido a usuario registrado

**Actor:** visitante sin cuenta · **UC:** 23, 35, 42, 01 · **Origen:** `05` 4.1

| #   | Pantalla                                                         | Acción              | Ruta → servicio                                                                                 |
| --- | ---------------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------- |
| 1   | `/torneo/[id]` (sin sesión)                                      | Llega por link      | `descubrimiento/obtenerFichaTorneo`                                                             |
| 2   | `/torneo/[id]/tabla`, `/fixture`, `/estadisticas`, `/reglamento` | Consulta sin cuenta | `obtenerTablaTorneo`, `obtenerFixturePublico`, `obtenerEstadisticasTorneo`, `listarReglamentos` |
| 3   | Ficha                                                            | Toca **Seguir**     | `/api/seguir` → `notificaciones/seguir` (sin sesión: debe pedir registro)                       |
| 4   | `/ingresar` (registro)                                           | Se registra         | `/api/registro` → `identidad/registrar`                                                         |
| 5   | `/cuenta-creada` → correo → `/acceso/confirmar/[...intencion]`   | Confirma            | `/api/acceso/confirmar` → `confirmarEmailCuenta`                                                |
| 6   | Vuelve a `/torneo/[id]`                                          | **Ya siguiéndolo**  | `registrarEjecutorSeguir` / acciones pendientes (`src/lib/accionesPendientes.ts`)               |

**Bifurcaciones:** ya tenía cuenta (→ ingreso, no cuenta duplicada, `02` UC-01 alt. 1); torneo `unlisted` (accesible por link igual, D-51); torneo cancelado (motivo visible, UC-21); id inexistente (404 con salida).
**Reglas:** el registro nunca interrumpe una consulta, sólo una acción; y al terminar **completa la acción** (`05` 4.1). El registro pide sólo identificador y nombre (D-52).
**Verificar:** que la intención sobreviva al correo de confirmación (otra pestaña, otro dispositivo, horas después); que el paso 6 no aterrice en `/inicio` genérico; que seguir dos veces no duplique (idempotencia).

---

## F-02 · Acceso — registro, confirmación, ingreso, recuperación y salida

**Actor:** cualquier persona · **UC:** 01 · **Tickets:** T3, T18

| #   | Pantalla                                                   | Acción                            | Ruta → servicio                                                       |
| --- | ---------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------- |
| 1   | `/ingresar`                                                | Registro                          | `/api/registro` → `registrar`                                         |
| 2   | `/cuenta-creada`                                           | Reenviar confirmación             | `/api/reenviar-confirmacion` → `reenviarConfirmacion`                 |
| 3   | `/acceso/confirmar/...`, `/auth/error`                     | Confirmar correo / enlace vencido | `/api/acceso/confirmar` → `confirmarEmailCuenta`, `completarRegistro` |
| 4   | `/ingresar`                                                | Ingreso                           | `/api/ingresar` → `iniciarSesion`                                     |
| 5   | `/recuperar-password`                                      | Pide recuperación                 | `/api/recuperar-password` → `solicitarRecuperacionPassword`           |
| 6   | `/restablecer-password`, `/restablecer-password/confirmar` | Nueva contraseña                  | `/api/restablecer-password(/confirmar)` → `restablecerPassword`       |
| 7   | Cualquier pantalla                                         | Cerrar sesión                     | `/api/cerrar-sesion`                                                  |

**Bifurcaciones:** correo ya registrado; credenciales inválidas (mensaje sin revelar si el correo existe); cuenta sin confirmar (`AvisoCuentaNoConfirmada`, qué puede y qué no hacer); enlace vencido o usado dos veces; límite de frecuencia (`src/lib/limiteFrecuencia.ts`).
**Verificar:** que ninguna ruta protegida quede accesible tras cerrar sesión; que una ruta con sesión vencida mande a `/ingresar` **y vuelva** a donde estaba; que el reenvío no permita spam.

---

## F-03 · Organizador — crear la organización y verificarla

**Actor:** usuario registrado → titular · **UC:** 06, 08 · **Ticket:** T7

| #   | Pantalla                                    | Acción            | Ruta → servicio                                                              |
| --- | ------------------------------------------- | ----------------- | ---------------------------------------------------------------------------- |
| 1   | `/organizador/gestionar` (sin organización) | Ofrece crear      | `asegurarOrganizacionPropia` / `listarMisOrganizaciones`                     |
| 2   | `/organizador/gestionar/crear`              | Crea              | `/api/organizaciones/crear` → `crearOrganizacion`                            |
| 3   | `/organizador/gestionar/perfil`             | Edita, sube logo  | `actualizarOrganizacion`, `/api/organizaciones/logo`                         |
| 4   | Panel / publicar                            | Pide verificación | `/api/organizaciones/solicitar-verificacion` → `solicitarVerificacionBasica` |
| 5   | Correo                                      | Confirma          | `confirmarVerificacionBasica` (y `_publicarTorneosNoListados`)               |
| 6   | `/organizador/[id]`                         | Perfil público    | `obtenerPerfilOrganizador`                                                   |

**Bifurcaciones:** varias organizaciones (selector de organización activa, `resolverOrganizacionActiva`); verificación pedida dos veces; correo de verificación vencido.
**Casos especiales:** torneo publicado que no aparece en la búsqueda porque la organización no está verificada (D-51).
**Verificar:** que al verificar, los torneos ya publicados como `unlisted` **pasen a listarse** (`descubrimientoAlVerificar.integration.test.ts`); que el mensaje distinga "no aparecés en la búsqueda" de "tu torneo no existe" y ofrezca verificar ahí mismo.

---

## F-04 · Organizador — del torneo en borrador al torneo publicado

**Actor:** titular / administrador · **UC:** 16, 17, 51, 26, 18 · **Origen:** `05` 4.2 · **Tickets:** T9, T10, T11, T12

| #   | Pantalla                                                     | Acción                                       | Ruta → servicio                                                                              |
| --- | ------------------------------------------------------------ | -------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 1   | `/torneo/crear`                                              | Datos generales, ciudad, dirección           | `/api/torneos` → `crearTorneo`; `/api/geocodificacion/buscar`                                |
| 2   | `/torneo/[id]/gestionar/configuracion/formato`               | Define formato                               | `/api/torneos/definir-formato` → `definirFormato`                                            |
| 3   | `/torneo/[id]/crear/reglamento` o `configuracion/reglamento` | Carga reglamento (texto/archivo) **u omite** | `/api/torneos/publicar-reglamento`, `/api/torneos/reglamento-archivo` → `publicarReglamento` |
| 4   | `configuracion/divisiones`                                   | Agrega división A/B/C                        | `/api/torneos/agregar-division` → `agregarDivision`                                          |
| 5   | `/torneo/[id]/gestionar/equipos`                             | Inscribe equipos a mano                      | `/api/inscripciones/manual` → `inscribirEquipoManual` (y `/api/equipos` para crearlos)       |
| 6   | `/torneo/[id]/crear/publicar`                                | Revisa y publica                             | `obtenerResumenParaPublicar`; `/api/torneos/publicar` → `publicarTorneo`                     |
| 7   | `gestionar/resumen`                                          | Ve el torneo publicado y cómo difundirlo     | `obtenerGestionTorneo`                                                                       |

**Bifurcaciones:** con o sin reglamento (no bloquea publicar, D-29); una o varias divisiones (cada una es un torneo completo con copia de ciudad, fechas, reglamento y colaboradores — D-103, D-105, D-106); equipos conocidos (UC-26) vs. buscar equipos (publicar y esperar); organización verificada o no (D-51); sin organización todavía (se crea en el camino).
**Casos especiales:** torneo publicado sin inscripciones; torneo publicado no listado.
**Verificar:** que cada paso deje entrar al siguiente sin saber la URL; que la división nueva copie **todo** lo que D-105 dice y nada más; que publicar con datos faltantes diga qué falta (no `DATOS_INVALIDOS` genérico); que un colaborador no pueda hacer ninguno de estos pasos.

---

## F-05 · Organizador — equipo de trabajo: administradores y colaboradores

**Actor:** titular · **UC:** 07, 52 · **Ticket:** T8

| #   | Pantalla                                             | Acción                                | Ruta → servicio                                                                                                                               |
| --- | ---------------------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `/organizador/gestionar/equipo`, `/invitar`          | Invita / quita administradores        | `/api/organizaciones/invitar-administrador`, `/quitar-administrador` → `invitarMiembro`, `quitarMiembro`, `listarMiembros`                    |
| 2   | `/torneo/[id]/gestionar/configuracion/colaboradores` | Asigna / quita colaborador del torneo | `/api/torneos/invitar-colaborador`, `/colaboradores`, `/quitar-colaborador` → `invitarColaborador`, `asignarColaborador`, `quitarColaborador` |
| 3   | `configuracion/administradores`                      | Ve quién administra                   | `listarColaboradoresTorneo`                                                                                                                   |
| 4   | (como colaborador) `/torneo/[id]/gestionar`          | Opera **sólo** fixture y resultados   | `obtenerMiRolEnTorneo`                                                                                                                        |

**Bifurcaciones:** invitado con y sin cuenta; quitar al último titular (debe impedirse); colaborador en varios torneos de organizaciones distintas.
**Casos especiales:** una persona colabora en varios torneos a la vez (D-32): debe quedar claro **en qué torneo opera**.
**Verificar:** que el colaborador vea Fixture y Resultados y **no** Configuración, Equipos ni estado (también entrando por URL); que al quitarlo pierda el acceso en el acto; que un colaborador del torneo A no opere el B de la misma organización.

---

## F-06 · Capitán — armar y mantener el equipo

**Actor:** capitán / delegado; jugador; DT · **UC:** 10, 11, 12, 13, 14, 15, 53 · **Ticket:** T19

| #   | Pantalla                                | Acción                                       | Ruta → servicio                                                                                            |
| --- | --------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1   | `/equipo/crear`                         | Crea equipo (nombre, género, escudo)         | `/api/equipos` → `crearEquipo`; `/api/equipos/escudo`                                                      |
| 2   | `/equipo/[id]/gestionar/invitar`        | Invita (con o sin cuenta, como jugador o DT) | `/api/equipos/invitar` → `invitarIntegrante`                                                               |
| 3   | `/equipo/[id]/invitacion` (el invitado) | Acepta / rechaza                             | `/api/equipos/responder-invitacion` → `responderInvitacion`                                                |
| 4   | `/equipo/[id]` (otra persona)           | Pide sumarse / retira el pedido              | `/api/solicitar-ingreso`, `/api/equipos/retirar-solicitud` → `solicitarIngreso`, `retirarSolicitudIngreso` |
| 5   | `/equipo/[id]/gestionar/solicitudes`    | Resuelve pedidos                             | `/api/equipos/resolver-solicitud` → `resolverSolicitudIngreso`                                             |
| 6   | `/equipo/[id]/gestionar`                | Cambia roles, quita, cancela invitación      | `/api/equipos/cambiar-rol`, `/quitar-integrante`, `/cancelar-invitacion`                                   |
| 7   | `/equipo/[id]/gestionar`                | Edita / archiva                              | `/api/equipos/actualizar`, `/api/equipos/archivar`                                                         |
| 8   | `/equipos`, `/equipo/[id]`              | Mis equipos / perfil público                 | `listarMisEquiposGestionables`, `obtenerEquipoPublico`                                                     |

**Bifurcaciones:** invitado sin cuenta (perfil sin cuenta, reclamable más adelante — UC-05 es de otra etapa); invitado como DT (no puede gestionar ni inscribir, `01` 4.4); pedido sin cuenta que se retoma tras registrarse; capitán que quiere irse (bloqueado hasta designar otro, con explicación); archivar con torneo en curso.
**Casos especiales:** institución con equipo masculino y femenino (D-83); "Seguir" y "Sumarme" en la misma pantalla (D-85); solicitudes vs. invitaciones pendientes separadas (D-85); alguien se va estando en un torneo en curso (sigue habilitado, D-87, D-18b).
**Verificar:** que el DT no vea acciones de gestión; que el equipo nunca quede sin capitán; que el pendiente diga quién tiene que actuar.

---

## F-07 · Capitán — de descubrir un torneo a estar inscripto

**Actor:** capitán · **UC:** 22, 23, 10, 51, 24 · **Origen:** `05` 4.4 · **Tickets:** T20, T22

| #   | Pantalla                           | Acción                                                    | Ruta → servicio                                                                      |
| --- | ---------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | `/torneos`                         | Elige ciudad, filtra                                      | `buscarTorneos`, `listarCiudades`                                                    |
| 2   | `/torneos` (evento con divisiones) | Elige división                                            | agrupación de certámenes                                                             |
| 3   | `/torneo/[id]`                     | Ve la ficha                                               | `obtenerFichaTorneo`, `obtenerMiInscripcionEnTorneo` (`/api/torneos/mi-inscripcion`) |
| 4   | Ficha → `BotonInscribirEquipo`     | Elige equipo **o crea uno sin perder el torneo**          | `/api/equipos/mios`; `/equipo/crear` con retorno                                     |
| 5   | Mismo paso                         | Acepta el reglamento con un clic (si hay)                 | guarda la versión aceptada (D-54)                                                    |
| 6   | Mismo paso                         | Envía la solicitud                                        | `/api/solicitar-inscripcion` → `solicitarInscripcion`                                |
| 7   | Ficha / inicio                     | Espera la resolución, **sigue el torneo automáticamente** | `seguir`                                                                             |

**Bifurcaciones:** sin equipo (crearlo dentro del flujo, F de `05` 4.4); equipo de otra categoría de género (avisa, no bloquea, D-82); cupo lleno; inscripciones cerradas; ya inscripto o pendiente; DT o jugador sin rol para inscribir; sin sesión (registro y vuelta, como F-01).
**Casos especiales:** la ciudad no tiene torneos (provincia / avisar / publicar, D-90); todavía no indicó ciudad; mira otra ciudad; el equipo se inscribió y no pasa nada visible (D-93); equipo sin plantel se inscribe (válido).
**Verificar:** que tras crear el equipo vuelva al torneo con el equipo elegido; que la versión de reglamento aceptada quede guardada; que la pantalla diga que el siguiente paso es del organizador; que reenviar no cree dos solicitudes.

---

## F-08 · Organizador — resolver inscripciones

**Actor:** titular / administrador · **UC:** 25, 26 · **Ticket:** T12

| #   | Pantalla                              | Acción                                        | Ruta → servicio                                       |
| --- | ------------------------------------- | --------------------------------------------- | ----------------------------------------------------- |
| 1   | `/torneo/[id]/gestionar` (pendientes) | Ve solicitudes como tarea                     | `_pendientes.ts`, `obtenerGestionTorneo`              |
| 2   | `/torneo/[id]/gestionar/equipos`      | Aprueba / rechaza (motivo, división sugerida) | `/api/inscripciones/resolver` → `resolverInscripcion` |
| 3   | (capitán) notificación                | Se entera                                     | `notificar`                                           |

**Bifurcaciones:** aprobar con cupo lleno (lista de espera o rechazo, según `11` T12); rechazo por **división equivocada** con división sugerida (D-108: la notificación lleva un paso para inscribirse ahí, la inscripción no se reasigna sola); aviso de categoría de género en la solicitud (D-82); dos administradores resolviendo a la vez.
**Verificar:** cupo bajo concurrencia (`cupoInscripciones.integration.test.ts`); que el rechazo por división lleve al capitán a la división sugerida y no al buscador.

---

## F-09 · Capitán — lista de buena fe (plantel habilitado)

**Actor:** capitán · **UC:** 27, 11 · **Ticket:** T20

| #   | Pantalla                                        | Acción                                                               | Ruta → servicio                                             |
| --- | ----------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1   | `/torneo/[id]/equipo/[equipoId]/lista-buena-fe` | Arma la lista                                                        | `obtenerListaDeBuenaFe`                                     |
| 2   | Mismo                                           | Suma a alguien (sin cuenta: entra; con cuenta: invitación pendiente) | `invitarIntegrante`                                         |
| 3   | Mismo                                           | Confirma                                                             | `/api/inscripciones/confirmar-plantel` → `confirmarPlantel` |

**Casos especiales:** faltan aceptar (pendientes en bloque aparte, D-98); jugador en dos equipos del mismo torneo (prohibido por defecto, configurable; aviso **al confirmar**, D-17b); equipo sin plantel (válido).
**Verificar:** que el conteo de habilitados no incluya pendientes; que la bifurcación con/sin cuenta se anticipe antes del toque.

---

## F-10 · Organizador — generar, ajustar y programar el fixture

**Actor:** titular / administrador (generar); + colaborador (programar) · **UC:** 29, 30 · **Tickets:** T13, T14

| #   | Pantalla                         | Acción                                    | Ruta → servicio                                                       |
| --- | -------------------------------- | ----------------------------------------- | --------------------------------------------------------------------- |
| 1   | `/torneo/[id]/gestionar/fixture` | Genera (liga, eliminación, grupos+llaves) | `/api/fixture/generar` → `generarFixture` (`_roundRobin`, `_bracket`) |
| 2   | Mismo                            | Revisa y confirma                         | `/api/fixture/confirmar` → `confirmarFixture`                         |
| 3   | Mismo (`PanelProgramarPartidos`) | Programa día, hora, cancha                | `/api/fixture/programar-partido` → `programarPartido`                 |
| 4   | Mismo                            | Reprograma un partido no jugado           | ídem; conserva fecha original y notifica (D-30)                       |

**Bifurcaciones:** cantidad impar de equipos (libre); regenerar antes de confirmar; intentar regenerar después de confirmado o con resultados; reprogramar un partido ya jugado (debe impedirse); relámpago (todo en una tarde).
**Casos especiales:** partido reprogramado varias veces (fecha vigente como dato principal, original visible).
**Verificar:** `fixtureValidacion.integration.test.ts` en los tres formatos; que equipos y seguidores reciban la notificación de reprogramación; que el fixture público muestre la fecha vigente.

---

## F-11 · Organizador / colaborador — ciclo semanal de carga de resultados

**Actor:** organizador, colaborador asignado; capitán cuando la carga es suya · **UC:** 31, 33, 34, 35, 46 · **Origen:** `05` 4.3 · **Tickets:** T15, T16, T30 · **El flujo más frecuente del producto.**

| #   | Pantalla                                   | Acción                                   | Ruta → servicio                                       |
| --- | ------------------------------------------ | ---------------------------------------- | ----------------------------------------------------- |
| 1   | `/torneo/[id]/gestionar/resultados`        | Lista de partidos pendientes de la fecha | `obtenerGestionTorneo`                                |
| 2   | Mismo (`PanelResultados`)                  | Carga el marcador **en la lista**        | `/api/partidos/cargar-resultado` → `cargarResultado`  |
| 3   | Mismo / `/torneo/[id]/partido/[partidoId]` | Goles y tarjetas (omitible)              | ídem (eventos)                                        |
| 4   | Mismo                                      | No se presentó / suspendido              | `/api/partidos/no-disputado` → `registrarNoDisputado` |
| 5   | Mismo                                      | Reprograma desde la misma lista          | `/api/fixture/programar-partido`                      |
| 6   | `/torneo/[id]/tabla`                       | Tabla actualizada sola                   | `_recalcularPosicion`, `obtenerTabla`                 |
| 7   | Gestión                                    | Ajuste de puntos (sanción)               | `/api/posiciones/ajustar-puntos` → `ajustarPuntos`    |
| 8   | (equipos y seguidores)                     | Notificados                              | `notificar`                                           |

**Bifurcaciones:** carga por el organizador (nace confirmado) vs. por el capitán (nace `loaded`, D-07b, D-95); corrección de un resultado ya cargado (visible y trazable); dos personas cargando el mismo partido; colaborador de otro torneo; partido de eliminación con empate (definición).
**Casos especiales:** resultado sin confirmar (distinto en partido y tabla); ganado por presentación (distinto de 3–0 jugado); torneo en una tarde (D-100, D-101); colaborador en varios torneos.
**Verificar:** atomicidad (`transaccionResultado.integration.test.ts`); que la tabla refleje el resultado **en la misma transacción**; criterios de desempate (`ordenDeDesempate.integration.test.ts`); que cargar seis partidos no obligue a entrar y salir de una pantalla por cada uno; idempotencia del doble toque.

---

## F-12 · Capitán / organizador — confirmar, disputar y resolver un resultado

**Actor:** capitán rival; organizador · **UC:** 32, 31, 35 · **Ticket:** T29 (criterios `Dado/cuando/entonces` completos) · **Tarea:** `confirmar-resultados-vencidos`

| #   | Pantalla                                       | Acción                                      | Ruta → servicio                                                             |
| --- | ---------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------- |
| 1   | `/inicio` / `/torneo/[id]/partido/[partidoId]` | Ve el resultado cargado por el rival        | `obtenerPartido`                                                            |
| 2   | `PanelResponderResultado`                      | Confirma                                    | `/api/partidos/confirmar-resultado` → `confirmarResultado`                  |
| 3   | Mismo                                          | Objeta con motivo                           | `/api/partidos/objetar-resultado` → `disputarResultado`                     |
| 4   | Gestión del torneo                             | El organizador resuelve fijando el marcador | `/api/partidos/resolver-objecion` → `resolverDisputa`                       |
| 5   | (tarea horaria)                                | Confirma lo vencido a las 72 h              | `/api/tareas/confirmar-resultados-vencidos` → `confirmarResultadosVencidos` |

**Bifurcaciones:** objetar un resultado que nació confirmado (dentro de 72 h sí, D-95; después no); disputa abierta congela el plazo; relámpago: al finalizar se confirma todo y se cierra la ventana (D-100); el mismo capitán que cargó intenta confirmar su propio resultado.
**Casos especiales:** resultado en disputa (la tabla lo computa marcado como provisorio, no se congela); confirmado por vencimiento (debe verse que fue por plazo, D-60).
**Verificar:** cada criterio de T29 uno por uno; que la disputa le aparezca al organizador **como tarea pendiente**; que la tabla se reaplique al resolver.

---

## F-13 · Organizador — ciclo de vida del torneo

**Actor:** titular / administrador · **UC:** 19, 20, 21, 51, 18 · **Ticket:** T10, T11

| #   | Pantalla                                        | Acción                                 | Ruta → servicio                                                                                          |
| --- | ----------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | `configuracion/datos`, `configuracion/reglas`   | Modifica el torneo publicado           | `/api/torneos/actualizar`, `/api/torneos/imagen` → `actualizarTorneo`                                    |
| 2   | `configuracion/estado` (`AccionesEstadoTorneo`) | Cierra inscripciones, inicia, finaliza | `/api/torneos/avanzar-estado` → `avanzarEstado`                                                          |
| 3   | `configuracion/estado` (`PanelCancelarTorneo`)  | Cancela / suspende con motivo          | `/api/torneos/cancelar` → `cancelarTorneo`                                                               |
| 4   | `configuracion` (`PanelDondeSeVe`)              | Cambia visibilidad / despublica        | `/api/torneos/visibilidad`, `/api/torneos/despublicar` → `cambiarVisibilidadTorneo`, `despublicarTorneo` |
| 5   | `configuracion/reglamento`                      | Modifica el reglamento en curso        | `publicarReglamento` (versión nueva)                                                                     |

**Bifurcaciones:** cada transición de `04` 4.1 — las válidas y **las inválidas** (saltar estados, volver atrás, finalizar con partidos sin resultado o disputas abiertas); despublicar con inscriptos; modificar un dato que ya usaron inscriptos (fechas, cupo por debajo de los inscriptos).
**Casos especiales:** torneo cancelado (motivo visible para inscriptos y seguidores); reglamento modificado en curso (qué cambió, desde cuándo, versión anterior accesible, inscriptos notificados — D-28).
**Verificar:** máquina de estados completa contra `04`; que cada cambio relevante notifique (`torneos/_notificarCambio`); `despublicarTorneo.integration.test.ts`, `progresoDelTorneo.integration.test.ts`.

---

## F-14 · Capitán / organizador — baja de un equipo del torneo

**Actor:** capitán (se va) u organizador (lo da de baja) · **UC:** 28 · **Ticket:** T17

| #   | Pantalla                              | Acción                             | Ruta → servicio                                         |
| --- | ------------------------------------- | ---------------------------------- | ------------------------------------------------------- |
| 1   | `/torneo/[id]/equipo/[equipoId]/baja` | Ve el resumen de consecuencias     | `obtenerResumenBajaDelTorneo`                           |
| 2   | Mismo                                 | Confirma con motivo                | `/api/inscripciones/dar-de-baja` → `darDeBajaDelTorneo` |
| 3   | Fixture / tabla                       | Pendientes ganados por los rivales | recálculo de tabla                                      |

**Bifurcaciones:** baja antes de empezar (libera cupo) vs. en curso (D-08b: jugados se mantienen, pendientes a favor del rival, salvo configuración); baja con resultados en disputa.
**Casos especiales:** un equipo abandona el torneo en curso (explicárselo a los rivales afectados).
**Verificar:** que la confirmación diga la consecuencia real; que los rivales reciban la explicación; que la tabla quede bien.

---

## F-15 · Jugador o capitán — consulta rápida ("¿cuándo juego?")

**Actor:** jugador, capitán · **UC:** 44, 35, 32 · **Origen:** `05` 4.6 · **Ticket:** T32

| #   | Pantalla                           | Acción                                               | Ruta → servicio                     |
| --- | ---------------------------------- | ---------------------------------------------------- | ----------------------------------- |
| 1   | `/inicio`                          | Próximo partido propio: rival, día, hora, cancha     | `obtenerInicio`, `obtenerActividad` |
| 2   | `/torneo/[id]/tabla`               | Cómo va el torneo                                    | `obtenerTablaTorneo`                |
| 3   | `/torneo/[id]/partido/[partidoId]` | Último resultado → confirmar/disputar si corresponde | F-12                                |
| 4   | Cualquier consulta                 | Comparte el link                                     | `CompartirBoton`                    |

**Bifurcaciones:** sin equipos; equipo sin torneo; torneo sin fixture todavía; varios equipos en varios torneos; partido reprogramado.
**Verificar:** que el próximo partido sea **el** próximo (zona horaria, `src/lib/zonaHoraria.ts`) y con la fecha vigente; que todo lo compartible tenga link y metadatos que se vean bien en mensajería; ninguna pantalla vacía sin salida.

---

## F-16 · Jugador — perfil, visibilidad e historial

**Actor:** jugador · **UC:** 02, 03, 04, 38, 37 · **Tickets:** T18, T31

| #   | Pantalla                    | Acción                          | Ruta → servicio                                                |
| --- | --------------------------- | ------------------------------- | -------------------------------------------------------------- |
| 1   | `/perfil`, `/perfil/editar` | Completa perfil, foto, posición | `/api/mi-perfil`, `/api/mi-perfil/foto` → `actualizarMiPerfil` |
| 2   | Mismo                       | Configura visibilidad           | `configurarVisibilidad`                                        |
| 3   | `/jugador/[id]`             | Perfil público con historial    | `obtenerPerfilPublico`, `obtenerHistorialDelJugador`           |
| 4   | `/equipo/[id]`              | Historial del equipo            | `obtenerEquipoPublico`                                         |

**Reglas:** ningún dato obligatorio más allá del nombre; un perfil incompleto nunca bloquea nada (D-13b, D-52); posición con cinco valores.
**Casos especiales:** jugador restringe su perfil (no desaparece de las estadísticas del torneo, D-14b).
**Verificar:** que restringido no exponga datos en ninguna superficie (perfil, plantel público, estadísticas, búsqueda); `historialDelJugador.integration.test.ts`.

---

## F-17 · Usuario registrado — seguir, actividad y notificaciones

**Actor:** usuario registrado · **UC:** 42, 43, 44, 46, 47 · **Tickets:** T25, T32, T33

| #   | Pantalla                           | Acción                            | Ruta → servicio                                                                                             |
| --- | ---------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | Ficha de torneo / perfil de equipo | Seguir / dejar de seguir          | `/api/seguir`, `/api/dejar-de-seguir` → `seguir`, `dejarDeSeguir`, `obtenerEstadoSeguimiento`               |
| 2   | `/inicio`                          | Actividad de lo que sigue         | `obtenerActividad`                                                                                          |
| 3   | `/notificaciones`                  | Lista, marca leída, va al destino | `/api/notificaciones`, `/api/notificaciones/marcar-leida` → `listarNotificaciones`, `marcarLeida`, `enlace` |
| 4   | `/notificaciones/preferencias`     | Elige qué recibir y por dónde     | `/api/notificaciones/preferencias` → `actualizarPreferenciaNotificacion`                                    |

**Verificar:** para **cada tipo** de `04` 4.12, qué evento lo dispara, a quién le llega, que su enlace lleve a una pantalla que existe y permite actuar, y que la preferencia lo apague de verdad. Un evento de `05`/`06` que debería notificar y no tiene tipo es un gap (efecto faltante). El canal email está apagado por decisión (puntos abiertos #2): no es gap.

---

## F-18 · Sistema — tareas programadas

**Actor:** sistema (`pg_cron` / Vercel cron) · **UC:** 32, 46, 39 · **Ticket:** T26

| Ruta                                        | Servicio                      | Qué verificar                                                                            |
| ------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------- |
| `/api/tareas/confirmar-resultados-vencidos` | `confirmarResultadosVencidos` | 72 h exactas; no toca disputas abiertas; reaplica la tabla; lote y presupuesto de tiempo |
| `/api/tareas/despachar-correos`             | `despacharCorreosPendientes`  | reintentos, no duplica, respeta preferencias                                             |
| `/api/tareas/recalcular-score`              | `recalcularScore`             | 3ª etapa en `07`: validar sólo si se pidió                                               |

**Verificar:** autenticación con `CRON_SECRET` (`api/tareas/_autenticacion.ts`), idempotencia (correrla dos veces seguidas no cambia nada), y que esté agendada en `pg_cron` (las migraciones `db/migrations/*cron*`, `*agendar*` y `*desagendar*` dicen cuáles están y cuáles se sacaron a propósito — el despacho de correos se desagendó).
