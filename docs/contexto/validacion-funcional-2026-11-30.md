# Validación funcional — toda la aplicación — 30/11/2026

> **Estado al 01/12/2026:** los 2 bloqueantes, los 9 altos y los 4 medios (gaps 1 a 15) están **resueltos**, igual que los tres bajos (16 a 18), cada uno con sus pruebas; el detalle está en cada gap. Sólo quedan las preguntas. Ver "Flujos después de los arreglos".

**Veredicto:** **no listo**. Hay 2 bloqueantes y 9 altos. Los bloqueantes son: un capitán puede pisar un resultado ya confirmado, y en eliminación directa un empate deja el torneo sin poder seguir. La red automática está entera en verde, pero no cubre ninguno de estos casos.

**Cobertura:**

- **Alcance:** los 18 flujos (F-01…F-18) y los 44 casos de uso del MVP, sobre el commit `4ae0a33`.
- **Red automática, todo corrido en este entorno con Postgres 16 local:**
  - Unitarias: **2451/2451** ✅
  - Integración: **115/115** ✅
  - Punta a punta: **89/89** ✅
- **Cómo se verificó:** lectura encadenada pantalla → ruta → servicio → base en todos los flujos. Los candidatos se demostraron contra la base real con `test/integracion/gapsFuncionales.integration.test.ts`: 10 pruebas, **las 10 fallan** (cada una es un gap o la pregunta D-51 × D-103).
- **Qué no se verificó:** correos reales, subida de archivos reales y teléfono físico (no hay Supabase ni Resend en el entorno). F-15 (consulta rápida) se validó sólo por e2e y por una lectura superficial.

## Gaps funcionales

### Bloqueantes

1. ✅ **RESUELTO** — **Un capitán puede pisar un resultado ya confirmado, o el que cargó el rival.** Tipo: permiso / integridad · UC-31, UC-32 · F-11 paso 2, F-12.
   - **Arreglo aplicado:** `cargarResultado` exige ahora, para una carga de equipo, que el partido esté esperando resultado (`ESTADOS_QUE_ESPERAN_RESULTADO`). Es el mismo criterio que ya usaba `obtenerPartido` para mostrar el formulario. Si no, responde `RESULTADO_YA_CARGADO`, con un mensaje que manda a confirmar u objetar, o a la organización para corregir. El organizador sigue corrigiendo como antes (T15).
   - **Pruebas:** `cargaDelCapitan.integration.test.ts` › "no recarga un resultado que el organizador ya confirmó", "el rival no pisa lo que cargó el otro capitán" y "el organizador sí corrige lo que cargó un capitán".
   - **Qué pasa:** `cargarResultado` sólo le impide recargar al capitán cuando el partido está `disputed` (`src/services/competencia/cargarResultado.ts:244`). Con un resultado `confirmed` por el organizador, el capitán lo recarga con otro marcador: el partido vuelve a `loaded` y la tabla cambia. Con un resultado `loaded` del rival pasa lo mismo: en vez de confirmar u objetar, lo pisa.
   - **Evidencia:** `gapsFuncionales` › "no puede recargar un resultado que el organizador ya confirmó" y "el rival no puede pisar el resultado cargado por el otro capitán". Las dos promesas **resolvieron** en vez de rechazar.
   - **Qué debería pasar:** un resultado `confirmed` sólo se reabre por objeción (`06` D-95). El rival responde confirmando u objetando (`11` T29, `02` UC-32). La corrección es del organizador (T15).
   - **A quién afecta:** a cualquier torneo donde los capitanes cargan. Se vuelve una guerra de recargas sin rastro, que es justo el riesgo que UC-32 existe para cerrar.
   - **Arreglo propuesto:** en `cargarResultado`, si quien carga habla por un equipo (`estadoResultado === 'loaded'`), rechazar cuando el partido ya tiene resultado (`estado = 'played'`) y no es el mismo capitán corrigiendo su propia carga todavía `loaded`. Usar un error propio, por ejemplo `RESULTADO_YA_CARGADO`, cuyo mensaje lleve a confirmar u objetar.

2. ✅ **RESUELTO** — **En eliminación directa, un empate deja el torneo sin poder seguir.** Tipo: faltante / callejón sin salida · UC-29, UC-31 · F-10 paso 1, F-11.
   - **Arreglo aplicado:** penales como dato aparte del marcador (migración `penales-en-partidos-de-llave`: `partido.penales_local` / `penales_visitante`, los dos juntos y distintos).
     - `cargarResultado` los **exige** cuando un partido de llave termina empatado (`LLAVE_EMPATADA_SIN_DEFINICION`) y los **rechaza** en cualquier otro partido.
     - `generarFixture` define al ganador con ellos.
     - Se cargan desde la pestaña Resultados del organizador y desde el formulario del capitán, que piden los penales sólo cuando hacen falta.
     - Se muestran en el detalle del partido ("X pasó por penales: 4 a 3"), en el fixture público y en "Cargados".
   - **Pruebas:** `llaveConPenales.integration.test.ts` (6 casos) y `PanelResultados.test.tsx` › "llave empatada".
   - **Queda para `06`:** registrar la decisión como regla `D-nn` (ver Preguntas).
   - **Qué pasa:** `cargarResultado` acepta 1 a 1 en un partido de llave. No hay forma de cargar penales ni el ganador. Después, `generarFixture` rechaza la ronda siguiente con *"Un partido de eliminación directa terminó empatado y no tiene ganador definido"* (`src/services/fixture/generarFixture.ts:120`). La única salida es mentir el marcador.
   - **Evidencia:** `gapsFuncionales` › "con las semifinales empatadas, la final se puede generar", que falla con `DATOS_INVALIDOS`.
   - **Qué debería pasar:** UC-20 paso 3 pide que el torneo avance de fase. `04` 4.8 excluye los penales como *evento* (goleadores), no como forma de definir una llave. **La documentación no dice cómo se define un empate en llave:** ver Preguntas.
   - **A quién afecta:** a todo torneo `knockout` o `groups_knockout`, incluidos los relámpago y cuadrangulares (D-100), con el organizador parado en la cancha.
   - **Arreglo propuesto:** en partidos sin `grupo_id`, pedir el ganador cuando hay empate (`equipo_ganador_id` o `goles_penales_*`). Validarlo en el servicio y usarlo en `determinarGanador`.

### Altos

3. ✅ **RESUELTO (01/12)** — **El rival no puede objetar un resultado que cargó el organizador.** Tipo: regla violada ⛔ · UC-32 · F-12 paso 3.
   - **Arreglo aplicado:** `disputarResultado` admite un segundo camino. Si el resultado nació `confirmed` por carga del organizador, cualquiera de los dos equipos puede objetarlo. Se lo reconoce porque nadie lo confirmó: `fecha_confirmacion_resultado` es nula. El plazo es de 72 h desde la carga; en un relámpago, hasta que el torneo finaliza (D-100). Si ya hubo una objeción resuelta, la decisión del organizador es final. La regla vive en `_rival.ts` y la usan el servicio y `obtenerPartido`. La pantalla del partido ofrece sólo "No coincide", con el plazo a la vista: no hay nada que confirmar, porque el resultado ya cuenta.
   - **Pruebas:** `gapsFuncionales` › [3]; `disputarResultado.test.ts` › "resultado cargado por el organizador" (6 casos).
   - **Qué pasa:** `disputarResultado` sólo admite `loaded` (`disputarResultado.ts:75`). Además, `resolverEquipoQueResponde` devuelve `null` cuando cargó alguien que no está en ningún plantel (`_rival.ts`), así que el capitán recibe `SIN_PERMISO`.
   - **Evidencia:** `gapsFuncionales` › "el equipo rival conserva la objeción durante 72 horas", que falla con `SIN_PERMISO`.
   - **Qué debería pasar:** `06` **D-95** dice: *"queda `confirmed` al instante… Pero el equipo rival conserva la objeción durante las mismas 72 horas"*. Lo mismo piden los criterios 3 y 4 de `11` T29.
   - **A quién afecta:** a los equipos de torneos donde el organizador no es neutral (D-95 lo dice explícitamente).
   - **Arreglo propuesto:** si cargó el organizador o un colaborador, que puedan objetar los dos equipos, sobre `confirmed` y dentro de las 72 h desde `fecha_carga_resultado`. Después del plazo, `RESULTADO_NO_OBJETABLE`. En un relámpago, hasta que el torneo pase a `finished`.

4. ✅ **RESUELTO (01/12)** — **Una organización sin verificar no puede publicar su segundo torneo nunca, aunque el primero ya haya terminado.** Tipo: regla violada · UC-18 · F-04 paso 6.
   - **Arreglo aplicado:** el límite cuenta sólo torneos vivos (`registration_open`, `registration_closed`, `in_progress`, `suspended`). Un finalizado ya no ocupa el lugar.
   - **Pruebas:** `gapsFuncionales` › [4].
   - **Qué pasa:** el límite cuenta `estado NOT IN ('draft','cancelled')` (`publicarTorneo.ts:90`), o sea que incluye los `finished`.
   - **Evidencia:** `gapsFuncionales` › "después de finalizar su torneo, puede publicar el siguiente", que falla con `LIMITE_TORNEOS_PUBLICADOS`.
   - **Qué debería pasar:** D-51 habla de *"un solo torneo publicado **a la vez**"*, con el fundamento de que *"el organizador real… en general tiene un torneo por vez"*.
   - **Arreglo propuesto:** contar sólo `registration_open`, `registration_closed`, `in_progress` y `suspended`.

5. ✅ **RESUELTO (01/12)** — **Dos notificaciones accionables del catálogo no las emite nadie.** Tipo: efecto faltante · UC-24, UC-27 · F-07 paso 6, F-08 paso 1, F-09.
   - **Arreglo aplicado:** `solicitarInscripcion` emite `registration_received` al titular y a los administradores. No a los colaboradores, que no resuelven inscripciones (D-32): se agregó `incluirColaboradores: false` a `usuariosQueGestionanElTorneo`. `resolverInscripcion` emite `roster_required` al aprobar, con un enlace a la ficha del torneo, que ofrece la lista de buena fe.
   - **Pruebas:** `gapsFuncionales` › [5] (3 casos).
   - **Qué pasa:** `registration_received` y `roster_required` sólo aparecen en `tipos.ts` y `enlace.ts`. Ningún servicio las emite.
   - **Evidencia:**
     - `gapsFuncionales` › "al organizador le llega `registration_received`" da 0 filas.
     - `grep -rn "'registration_received'\|'roster_required'" src/services` sólo encuentra `enlace.ts`.
     - Además, la lista de buena fe sólo se alcanza desde la ficha del torneo (`BotonInscribirEquipo.tsx:328`): ni el inicio ni la gestión del equipo la ofrecen.
   - **Qué debería pasar:** `04` 4.12 las define como accionables, y `07` §3 pone *"inscripción recibida/resuelta"* entre las notificaciones del MVP.
   - **A quién afecta:**
     - Al organizador, que no se entera de una inscripción si no abre el panel.
     - Al capitán aprobado, a quien nadie le pide la lista.
   - **Arreglo propuesto:**
     - `solicitarInscripcion` notifica `registration_received` a `usuariosQueGestionanElTorneo`.
     - `resolverInscripcion` (al aprobar) notifica `roster_required` al capitán y al delegado.

6. ✅ **RESUELTO (01/12)** — **Motivos que se guardan y nadie muestra: cancelación del torneo y baja del rival.** Tipo: efecto faltante · UC-21, UC-28 · F-13 paso 3, F-14 paso 3.
   - **Arreglo aplicado:** la ficha pública de un torneo cancelado muestra "Torneo cancelado" con el motivo del catálogo y el detalle. El detalle del partido muestra por qué no se jugó. La baja guarda un texto legible ("X se dio de baja del torneo. Motivo: El equipo se retiró.") en vez del código crudo. Esto también cierra el bajo 18.
   - **Pruebas:** `gapsFuncionales` › [6] (2 casos).
   - **Qué pasa:**
     - `torneo.motivo_cancelacion` sólo se escribe (`cancelarTorneo.ts:64`). No lo lee ni la ficha pública ni la notificación.
     - `partido.motivo_no_disputado` tampoco lo lee ninguna pantalla.
     - La baja no notifica a los rivales (`darDeBajaDelTorneo.ts`, en la cabecera: *"no se notifica acá"*).
   - **Evidencia:** `grep -rln "motivo_cancelacion\|motivoCancelacion" src` sólo encuentra el servicio, el formulario y las etiquetas. `grep "motivo_no_disputado"` sólo encuentra los dos servicios que lo escriben.
   - **Qué debería pasar:**
     - `02` UC-21 y `05` §5: *"El motivo debe ser visible para los equipos inscriptos y los seguidores"*.
     - `05` §5 sobre la baja: *"El diseño tiene que poder explicárselo a los rivales afectados"*.
   - **Arreglo propuesto:** devolver el motivo en `obtenerFichaTorneo` y en `obtenerFixturePublico`/`obtenerPartido`, y mostrarlo junto al badge.

7. ✅ **RESUELTO (01/12)** — **Crear el equipo desde la inscripción pierde el torneo.** Tipo: retorno perdido · UC-10, UC-24 · F-07 paso 4.
   - **Arreglo aplicado:** "Creá tu equipo" lleva a `/equipo/crear?torneoId=…`. Al crear, vuelve a `/torneo/{id}?inscribir=1`, con el panel abierto. La cabecera vuelve al torneo y el texto lo anticipa. El id se valida como UUID.
   - **Pruebas:** `FormularioCrearEquipo.test.tsx` › "si llegó desde Inscribir a mi equipo…".
   - **Qué pasa:** en el paso "sin equipos", el enlace va a `/equipo/crear` sin contexto (`BotonInscribirEquipo.tsx:303`). Al crear, la pantalla manda a `/equipo/{id}` (`FormularioCrearEquipo.tsx:127`).
   - **Qué debería pasar:** `05` 4.4 dice *"El paso F es el que más se suele romper… Crear el equipo tiene que ocurrir dentro del flujo de inscripción, con el torneo esperándolo del otro lado"*.
   - **Arreglo propuesto:** `/equipo/crear?torneoId=…`, y al terminar ir a `/torneo/{torneoId}?inscribir=1` (el panel ya sabe reabrirse con ese parámetro).

8. ✅ **RESUELTO (01/12)** — **"Pedir sumarme" sin sesión no vuelve al equipo.** Tipo: retorno perdido · UC-53 · F-06 paso 4.
   - **Arreglo aplicado:** el 401 manda a `/ingresar?accion=sumarme&equipoId=…`. Al ingresar o registrarse, la persona vuelve a `/equipo/{id}?sumarme=1` y el botón **completa el pedido** a la vista, salvo que ya sea del equipo o ya lo haya pedido. `/ingresar` ahora acepta sólo UUID en los ids de las acciones pendientes.
   - **Pruebas:** `BotonPedirSumarme.test.tsx` (3 casos).
   - **Qué pasa:** ante un 401 hace `router.push('/ingresar')` sin acción ni destino (`BotonPedirSumarme.tsx:82`). Después de ingresar, la persona cae en `/inicio`.
   - **Qué debería pasar:** `05` 4.1 dice *"cuando interrumpe, completa la acción al terminar"*.
   - **Ya conocido:** es el punto abierto **#10**, que se cerró el 02/10 sólo para "Inscribir a mi equipo". El título de ese punto hablaba de pedir sumarse, y eso **sigue abierto**.
   - **Arreglo propuesto:** `/ingresar?accion=sumarme&equipoId=…` y registrar el ejecutor en `accionesPendientes`.

9. ✅ **RESUELTO (01/12)** — **Editar sólo la descripción avisa a todos que "cambió el reglamento".** Tipo: regla violada ⛔ · UC-19 · F-13 paso 1.
   - **Arreglo aplicado:** `actualizarTorneo` compara contra los valores guardados y notifica sólo si cambió la fecha de inicio, la sede o el cupo. El tipo de notificación sigue siendo una pregunta abierta (ver Preguntas).
   - **Pruebas:** `gapsFuncionales` › [9].
   - **Qué pasa:**
     - El formulario manda siempre `cupoEquipos`, `direccion` y `fechaInicioEstimada` (`FormularioEditarTorneo.tsx:129`).
     - El servicio notifica si el campo **viene**, no si **cambió** (`actualizarTorneo.ts:161`).
     - Encima usa el tipo `tournament_rules_updated` ("Cambió el reglamento de tu torneo") para un cambio de sede, fecha o cupo.
   - **Evidencia:** `gapsFuncionales` › "cambiar la descripción no notifica", que falla: crea notificaciones.
   - **Qué debería pasar:** el criterio de `11` T10 dice *"cuando se le cambia la descripción, entonces se guarda sin notificar"*. D-22b: *"notificar todo entrena a la gente a ignorar las notificaciones"*.
   - **Arreglo propuesto:** comparar contra los valores actuales antes de notificar. Pregunta aparte: qué tipo usar para cambios de fecha, sede o cupo.

10. ✅ **RESUELTO (01/12)** — **Una baja con el fixture armado y el torneo sin empezar, o suspendido, deja partidos fantasma.** Tipo: integridad · UC-28 · F-14 paso 2.
   - **Arreglo aplicado:** la baja decide por "¿el equipo ya tiene partidos en el fixture?" y no por el estado del torneo. Si los tiene, aplica la regla de pendientes de D-08b y no promueve a nadie de la lista de espera.
   - **Pruebas:** `gapsFuncionales` › [10]; `darDeBajaDelTorneo.test.ts` › "con el fixture armado pero el torneo suspendido…".
    - **Qué pasa:** los partidos pendientes sólo se resuelven si el torneo está `in_progress` (`darDeBajaDelTorneo.ts:168`).
      - Con `suspended`, o con `registration_closed` y el fixture confirmado, el equipo dado de baja sigue en el fixture con sus partidos pendientes.
      - Además se promueve a alguien de la lista de espera, que no está en ese fixture.
    - **Evidencia:** `gapsFuncionales` › "con el torneo suspendido, sus partidos pendientes se resuelven igual" quedan **3** partidos pendientes del equipo que se fue.
    - **Qué debería pasar:** `06` D-08b.
    - **Arreglo propuesto:** decidir por "¿hay fixture confirmado?" y no por el estado del torneo. Si lo hay, aplicar la regla de partidos pendientes.

11. ✅ **RESUELTO (01/12)** — **"Reprogramar" un partido ya resuelto como walkover lo vuelve a `scheduled` sin revertir la tabla.** Tipo: estado / integridad · UC-30, UC-33 · F-10 paso 4, F-11 paso 5.
   - **Arreglo aplicado:** `programarPartido` acepta sólo `unscheduled`, `scheduled` y `postponed` (`ESTADOS_QUE_ESPERAN_RESULTADO`). Tampoco permite reprogramar con el torneo `finished` o `cancelled`.
   - **Pruebas:** `gapsFuncionales` › [11].
    - **Qué pasa:** `programarPartido` sólo bloquea `played` (`programarPartido.ts:67`). Un `walkover` (o `cancelled`) pasa a `scheduled` con los goles y la tabla todavía aplicados. Lo mismo pasa con los walkovers que dejó una baja.
    - **Evidencia:** `gapsFuncionales` › "un partido dado por ganado por presentación no se puede reprogramar" **se reprogramó**.
    - **Qué debería pasar:** `11` T16: sólo `postponed → scheduled`. `04` 4.6.
    - **Arreglo propuesto:** permitir sólo `unscheduled`, `scheduled` y `postponed`. Tampoco con el torneo `finished` o `cancelled`.

### Medios

12. ✅ **RESUELTO (01/12)** — **17 pantallas con sesión mandan a `/ingresar` sin volver.** Tipo: retorno perdido · F-02.
    - **Arreglo aplicado:** las 16 pantallas con sesión (todas menos `/inicio`, que ya es el destino por defecto) mandan a `/ingresar?volverA=<su ruta>`. Al ingresar, la persona vuelve ahí. Los dos layouts de gestión no conocen la subruta, así que vuelven a la raíz de su sección. `volverA` se valida en `lib/volverTrasIngresar.ts`: sólo rutas internas, sin `//`, `/\`, esquemas, caracteres de control ni `/ingresar`. Crear cuenta sigue yendo a confirmar el correo.
    - **Pruebas:** `volverTrasIngresar.test.ts` (14 casos), `FormularioIngreso.test.tsx` (2) y `pantallasSinCobertura.spec.ts` › "volver tras ingresar" (2, e2e).
    - **Qué pasa:** `redirect('/ingresar')` en `src/app/**/page.tsx` y en los layouts de gestión. El caso más caro es `/equipo/[id]/invitacion`: el enlace de la notificación `team_invitation`, con la sesión vencida, termina en `/inicio`, que no muestra invitaciones pendientes.
    - **Qué debería pasar:** UC-01 alt. 2 pide resolver la invitación *"en el mismo movimiento"*. Checklist §7.
    - **Arreglo propuesto:** un `?volverA=` validado (sólo rutas internas) en `/ingresar`.
13. ✅ **RESUELTO (01/12)** — **Corregir un resultado no deja rastro del marcador anterior.** Tipo: parcial · UC-31.
    - **Arreglo aplicado:** tabla nueva `correccion_resultado` (migración `rastro-de-correcciones-de-resultado`). `cargarResultado` guarda, en la misma transacción, el marcador y los penales anteriores y nuevos, quién y cuándo, cada vez que cambia un resultado ya cargado. Volver a guardar el mismo marcador no cuenta. El detalle del partido muestra cada corrección ("Se corrigió: era 2 a 1 · lo cambió X · fecha"), también sin sesión. La ventana de 72 h sigue reiniciándose con la corrección: ver Preguntas.
    - **Pruebas:** `correccionDeResultado.integration.test.ts` (3 casos).
    - **Qué pasa:** la corrección sobreescribe `cargado_por_usuario_id` y `fecha_carga_resultado` (`cargarResultado.ts:390`). Se sabe quién hizo la última carga, no qué había antes. Además, la ventana de 72 h vuelve a empezar.
    - **Qué debería pasar:** `05` §5: *"La corrección es visible y trazable"*. T15 se cumple en lo mínimo (quién y cuándo).
14. ✅ **RESUELTO (01/12)** — **Relámpago: al finalizar, los resultados `loaded` no se confirman "ahí".** Tipo: parcial · T29 criterio 6.
    - **Arreglo aplicado:** `avanzarEstado` a `finished` confirma, en un relámpago, los `loaded` sin objeción abierta, por el mismo camino que la tarea horaria (`confirmarResultado` con el contexto de sistema). Si alguno falla, no frena la finalización: lo retoma la tarea.
    - **Pruebas:** `cierreDelRelampago.integration.test.ts` (relámpago sí, liga larga no).
    - **Qué pasa:** quedan esperando la tarea horaria (`confirmarResultadosVencidos.ts:86`), hasta una hora después de entregar la copa.
    - **Arreglo propuesto:** confirmarlos en `avanzarEstado` cuando el destino es `finished` y la ventana del torneo es de 3 días o menos.
15. ✅ **RESUELTO (01/12)** — **Sin prueba e2e:** 25 pantallas (ver `trazabilidad.md`). Entre ellas, `/torneo/[id]/equipo/[equipoId]/baja`, `/torneo/[id]/estadisticas` y `/equipo/[id]/invitacion`, las tres en flujos críticos.
    - **Arreglo aplicado:** `pantallasSinCobertura.spec.ts` abre las 12 pantallas que quedaban sin e2e. Son 9 públicas y 4 con sesión (la invitación pendiente, la baja, y los dos pasos del armado de un torneo ya publicado). El escenario sembrado suma un usuario con una invitación pendiente (`usuarios.invitadoId`). La trazabilidad del skill ahora reconoce las rutas que un spec arma por partes: antes figuraban 25 pantallas sin e2e, y 13 eran falsos positivos de las secciones de Configuración.
    - **Pruebas:** 15 pruebas e2e nuevas. La suite completa tiene 104.

### Bajos

16. ✅ **RESUELTO (01/12)** — **Finalizar el torneo con objeciones abiertas no lo advierte.** El aviso cuenta partidos sin jugar, no disputas (`AccionesEstadoTorneo.tsx:166`). Es una sugerencia sin regla escrita.
    - **Arreglo aplicado:** con objeciones sin resolver, "Finalizar torneo" deja de ser la acción sugerida. La confirmación dice cuántas hay y qué se pierde: después de finalizar sólo se pueden dejar como están, ya no corregir (la carga de resultados exige el torneo en curso). Tiene apoyo en `06` D-23b: finalizar es manual porque el organizador suele tener que "resolver una disputa" antes.
    - **Pruebas:** `AccionesEstadoTorneo.test.tsx` › "con objeciones abiertas, no lo sugiere…"
17. ✅ **RESUELTO (01/12)** — **`src/lib/accionesPendientes.ts:10` dice que la inscripción no se retoma, y eso ya se resolvió.** Comentario desactualizado.
18. ✅ **RESUELTO (01/12, con el gap 6)** — **El texto `motivo_no_disputado` guarda el código crudo** (`"(motivo: withdrew)"`). Hoy no se muestra en ningún lado (ver el gap 6), pero el día que se muestre va a llevar vocabulario de sistema.

### Preguntas (documentación ambigua o contradictoria)

- **¿Corregir un resultado reinicia la ventana de 72 horas?** Hoy sí: la corrección reescribe `fecha_carga_resultado`. Si lo corrigió el organizador, es una carga nueva y D-95 aplicaría de nuevo; si la corrección resolvió una objeción, la decisión ya es final (gap 3). Falta decirlo en `06`.

- **¿Cómo se define un empate en una llave?** La documentación no lo dice. **Decisión tomada para destrabar el gap 2, pendiente de confirmar y de registrar en `06`:** penales cargados aparte del marcador, obligatorios sólo en una llave empatada. No cubre definiciones que no sean por penales (sorteo, alargue cargado aparte): si hacen falta, se agrega un "ganador por decisión" sobre la misma columna.
- **D-51 × D-103: la división B del mismo evento, ¿cuenta como "otro torneo publicado"?** Hoy una organización sin verificar **no puede publicar la B** si ya publicó la A.
  - Evidencia: `gapsFuncionales` › "pregunta D-51 × D-103", que falla con `LIMITE_TORNEOS_PUBLICADOS`.
  - El espíritu de D-103 (*"cada división es un torneo completo"*) y el de D-51 (frenar cuentas descartables) chocan.
- **¿Qué tipo de notificación corresponde a un cambio de fecha, sede o cupo?** El catálogo `04` 4.12 no tiene uno, y se está usando "Cambió el reglamento".
- **UC-28: ¿la baja tiene que notificar a los rivales y al organizador?** `02` no pone Notificación entre sus entidades, pero `05` §5 pide explicárselo a los rivales.

## Flujos

| Flujo                                | Actor                 | Resultado | Paso que falla                                | Gaps     |
| ------------------------------------ | --------------------- | --------- | --------------------------------------------- | -------- |
| F-01 Visitante → registrado          | Visitante             | ✅        | —                                             | 0        |
| F-02 Acceso                          | Cualquiera            | ⚠️        | volver tras ingresar                          | 12       |
| F-03 Organización y verificación     | Titular               | ✅        | —                                             | 0        |
| F-04 Borrador → publicado            | Titular               | ❌        | 6 publicar (2º torneo / división B)           | 4, ❓    |
| F-05 Administradores y colaboradores | Titular               | ✅        | —                                             | 0        |
| F-06 Armar el equipo                 | Capitán               | ⚠️        | 4 pedir sumarme sin sesión                    | 8, 12    |
| F-07 Descubrir → inscripto           | Capitán               | ❌        | 4 crear equipo sin perder el torneo           | 7, 5     |
| F-08 Resolver inscripciones          | Organizador           | ⚠️        | 1 no se entera                                | 5        |
| F-09 Lista de buena fe               | Capitán               | ⚠️        | entrada (nadie la pide)                       | 5        |
| F-10 Fixture                         | Organizador           | ❌        | 1 ronda siguiente con empate; 4 reprogramar   | 2, 11    |
| F-11 Carga de resultados             | Org. / colab. / cap.  | ❌        | 2 el capitán pisa lo confirmado               | 1, 13    |
| F-12 Confirmar / objetar             | Capitán / organizador | ❌        | 3 objetar lo cargado por el organizador       | 3, 14    |
| F-13 Ciclo de vida                   | Titular               | ⚠️        | 1 editar notifica; 3 motivo invisible         | 9, 6, 16 |
| F-14 Baja del torneo                 | Capitán / org.        | ❌        | 2 torneo suspendido / sin empezar             | 10, 6    |
| F-15 ¿Cuándo juego?                  | Jugador / capitán     | ✅ (e2e)  | —                                             | 0        |
| F-16 Perfil y visibilidad            | Jugador               | ✅        | —                                             | 0        |
| F-17 Seguir y notificaciones         | Registrado            | ⚠️        | tipos accionables sin emisor                  | 5        |
| F-18 Tareas programadas              | Sistema               | ✅        | —                                             | 0        |

## Flujos después de los arreglos (01/12)

| Flujo                         | Antes | Ahora | Lo que queda                                                    |
| ----------------------------- | ----- | ----- | --------------------------------------------------------------- |
| F-02 Acceso                   | ⚠️    | ✅    | —                                                               |
| F-04 Borrador → publicado     | ❌    | ⚠️    | ❓ D-51 × D-103 (la división B de un evento sin verificar)      |
| F-06 Armar el equipo          | ⚠️    | ✅    | —                                                               |
| F-07 Descubrir → inscripto    | ❌    | ✅    | —                                                               |
| F-08 Resolver inscripciones   | ⚠️    | ✅    | —                                                               |
| F-09 Lista de buena fe        | ⚠️    | ✅    | —                                                               |
| F-10 Fixture                  | ❌    | ✅    | —                                                               |
| F-11 Carga de resultados      | ❌    | ✅    | ❓ ¿la corrección reinicia la ventana de 72 h?                  |
| F-12 Confirmar / objetar      | ❌    | ✅    | —                                                               |
| F-13 Ciclo de vida            | ⚠️    | ✅    | ❓ tipo de aviso para cambios de fecha, sede o cupo             |
| F-14 Baja del torneo          | ❌    | ✅    | ❓ ¿notificar a los rivales?                                    |
| F-17 Seguir y notificaciones  | ⚠️    | ✅    | —                                                               |

Los flujos que no figuran ya estaban en ✅.

## Cobertura por caso de uso

Lo que se contrastó contra criterios de `11` y reglas de `06`. No es un conteo exhaustivo de cada criterio: dice dónde quedó cada caso.

| UC               | Contra qué                       | Resultado                                                                 |
| ---------------- | -------------------------------- | ------------------------------------------------------------------------- |
| UC-18/19/20      | T10                              | ⛔ editar la descripción notifica (9) · ❓ D-51 × D-103 · el resto cumple |
| UC-21            | UC-21, `05` §5                   | ❌ motivo invisible (6)                                                  |
| UC-24/25/26      | T12, T20                         | ❌ falta `registration_received` (5) · el resto cumple (cupo, división, reglamento, idempotencia) |
| UC-27            | T20                              | 🟠 falta `roster_required` y una entrada visible (5)                     |
| UC-28            | D-08b                            | ❌ partidos fantasma (10) · ❓ ¿notificar a los rivales?                 |
| UC-29/30         | T13, T14, T16                    | ❌ empate en llave (2) · ❌ reprogramar un walkover (11)                 |
| UC-31/33         | T15, T16                         | ❌ el capitán pisa (1) · 🟠 corrección sin rastro (13) · el resto cumple  |
| UC-32            | T29, D-95, D-100                 | ⛔ no se objeta lo del organizador (3) · 🟠 relámpago espera la tarea (14) |
| UC-01/12/53      | `05` 4.1, UC-01 alt. 2           | ❌ pedir sumarme (8) · 🟠 retorno tras ingresar (12)                     |
| UC-04, 36–38, 42–47, 06–08, 51–52 | sus reglas y pruebas | ✅ sin gaps encontrados (salvo las notificaciones del gap 5)              |

## Lo que está sólido

- **Atomicidad y concurrencia de la carga de resultados:** versión en el `WHERE`, tabla aplicada como diferencia y reversión en la corrección (`transaccionResultado`, `idempotencia`).
- **El cupo de inscripciones bajo concurrencia,** con la fila del torneo tomada en la transacción (`cupoInscripciones.integration.test.ts`).
- **Permisos por rol contra la base real** (`permisos.integration.test.ts`). En el navegador, las pantallas de gestión resuelven el rol cada una por su cuenta (`_guardDeSeccion`).

## Pruebas escritas durante la validación

`test/integracion/gapsFuncionales.integration.test.ts`: una prueba (o más) por cada gap alto, todas **normales** desde que se resolvieron. Quedan como regresión. Los gaps 1 y 2 viven en `cargaDelCapitan` y `llaveConPenales`.

La única con `it.fails` es la **pregunta** D-51 × D-103. No es un gap sino una decisión pendiente: el día que se decida, esa prueba se pone en rojo y hay que pasarla a `it`.

Los gaps medios 12 a 15 tienen sus pruebas en `correccionDeResultado`, `cierreDelRelampago`, `volverTrasIngresar.test.ts` y `pantallasSinCobertura.spec.ts` (e2e).
