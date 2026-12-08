# Checklist de validación funcional — INVICTA

Qué verificar en cada caso de uso y en cada paso de un flujo. Si un punto
no aplica, se salta; si aplica y no se cumple, es un gap. Ante una duda de
regla manda `06`; de estados, `04` sección 4; de quién puede qué, `01`
4.4 y `src/lib/permisos.ts`.

## Severidades

- **Bloqueante** — un flujo principal no se puede completar, se pierde o se corrompe un dato, alguien hace lo que no tiene permiso, o el producto **miente** sobre un dato (un provisorio mostrado como firme, una acción que dice que pasó y no pasó).
- **Alta** — incumple un criterio de aceptación de `11` o una regla `[Definido]` de `02`/`05`/`06`; un camino alternativo documentado no existe; una persona real queda trabada sin salida.
- **Media** — funciona pero con un hueco visible: un efecto secundario que falta (una notificación), un caso borde no contemplado, una regla cumplida sin ninguna prueba que la fije en un flujo crítico (F-04, F-07, F-11, F-12).
- **Baja** — sin prueba en flujos secundarios, mensajes de error genéricos donde podría haber uno específico, sugerencias sin regla escrita.

## Taxonomía de gaps

| Tipo                           | Qué es                                                                                   | Ejemplo                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Faltante**                   | El caso de uso o el paso no existe                                                       | No hay forma de objetar un resultado                                               |
| **Parcial**                    | Existe el camino feliz y no el alternativo documentado                                   | Se puede rechazar una inscripción, pero no sugerir otra división (D-108)           |
| **Inalcanzable**               | Existe en el servidor y ninguna pantalla lo ofrece, o sólo se llega sabiendo la URL      | Ruta de API sin llamador                                                           |
| **Callejón sin salida**        | La persona queda en una pantalla sin siguiente paso, o en un error sin motivo ni salida  | Búsqueda vacía sin "ver provincia / avisarme / publicar"                           |
| **Retorno perdido**            | Un flujo interrumpido (registro, correo, sesión vencida) no vuelve ni completa la acción | Toca "Seguir", se registra, aterriza en `/inicio` sin seguir                       |
| **Regla violada**              | El código hace otra cosa que la regla `D-nn` o el criterio                               | Confirma a las 48 h en vez de 72                                                   |
| **Permiso**                    | Un actor puede lo que no debe, o no puede lo que debe                                    | Colaborador que entra a Configuración por URL                                      |
| **Estado / transición**        | Una acción permitida en un estado inválido, o una transición de `04` que falta o sobra   | Reprogramar un partido ya jugado                                                   |
| **Efecto faltante**            | La acción principal anda pero no dispara lo que debe                                     | Reprogramar no notifica a los equipos                                              |
| **Integridad**                 | Datos derivados desincronizados, duplicados, carreras                                    | La tabla no se reaplica al resolver una disputa; doble inscripción por doble toque |
| **Sin prueba**                 | Funciona hoy, nada lo fija                                                               | Regla de cupo sin prueba de concurrencia                                           |
| **Desalineación doc ↔ código** | El código razonable contradice una doc que parece vieja                                  | Va como **pregunta**                                                               |

## 1. Completitud del caso de uso

- [ ] Flujo principal de `02` completo, paso por paso.
- [ ] Cada flujo alternativo / excepción de `02` existe y hace lo que dice.
- [ ] Cada criterio `Dado / cuando / entonces` del ticket de `11` se cumple — uno por uno, citando dónde.
- [ ] Las precondiciones se validan en el **servicio** (no sólo escondiendo el botón).
- [ ] El "resultado esperado" de `02` es observable por la persona (no sólo en la base).

## 2. Permisos (actor correcto, y sobre todo el incorrecto)

- [ ] Sin sesión → `NO_AUTENTICADO` y la pantalla manda a ingresar **y vuelve**.
- [ ] Cada actor de `01` 4.4 que **no** debe → `SIN_PERMISO`, también llamando a la ruta directo, no sólo por la interfaz.
- [ ] Casos finos: DT (dirige, no compromete al equipo); colaborador (opera, no define; sólo su torneo, D-32); administrador vs. titular; capitán de **otro** equipo; integrante con vínculo pendiente o dado de baja.
- [ ] La pantalla no ofrece acciones que el servidor va a rechazar (y si las muestra deshabilitadas, dice por qué — `MotivoDeshabilitado`).
- [ ] Cada pantalla de gestión resuelve el rol por su cuenta (no confía en el layout — ver `test/e2e/README.md`).

## 3. Estados y transiciones (`04` sección 4)

- [ ] Para la entidad que la acción toca, listar sus estados y probar la acción en **cada uno**: debe funcionar sólo en los válidos y rechazar el resto con un mensaje que diga por qué.
- [ ] Toda transición de `04` existe; ninguna transición no documentada es posible.
- [ ] Estados terminales (cancelado, finalizado, archivado) no se reabren salvo que la regla lo diga.
- [ ] Lo que depende del tiempo (72 h de D-60, relámpago D-100, fechas del torneo) se calcula con la zona horaria correcta (`src/lib/zonaHoraria.ts`) y en los bordes exactos.

## 4. Entradas

- [ ] Campos obligatorios mínimos (D-52: sólo lo que la acción necesita); los opcionales nunca bloquean.
- [ ] Validación con `zod` en el borde y errores `DATOS_INVALIDOS` que digan **qué** campo y por qué.
- [ ] Límites: textos largos, cero, negativos, cupo 1, cupo menor a los inscriptos, fechas pasadas, fin antes del inicio, archivos (tipo y tamaño).
- [ ] Ids inexistentes o de otra entidad → `NO_ENCONTRADO`, nunca 500.

## 5. Idempotencia y concurrencia

- [ ] Repetir el pedido (doble toque, reintento de red) no duplica (ver `idempotencia.integration.test.ts`).
- [ ] Dos personas a la vez sobre lo mismo (dos admins resolviendo, dos cargando el resultado, inscripciones contra el último lugar de cupo) → una gana, la otra recibe `CONFLICTO_DE_VERSION` u otro error claro.
- [ ] Las operaciones de varios pasos son atómicas: o entra todo o nada (resultado + tabla + eventos).

## 6. Efectos secundarios

- [ ] Notificaciones: cada evento que `02`/`05`/`06` dice que avisa, avisa — al destinatario correcto, con un enlace que lleva a una pantalla donde se puede actuar, y respetando preferencias (UC-47).
- [ ] Datos derivados se actualizan en la misma operación: tabla de posiciones, estadísticas, historial del jugador, contadores de cupo, actividad.
- [ ] Seguimientos automáticos (inscribirse sigue el torneo).
- [ ] Trazabilidad de cambios donde la regla la pide: resultado corregido (quién y cuándo), partido reprogramado (fecha original), reglamento versionado (D-28), versión de reglamento aceptada (D-54).
- [ ] Caché: lo público está cacheado a propósito (T21); verificar que la acción **invalide** lo que cambia (la ficha y la tabla muestran el resultado nuevo).

## 7. Continuidad del flujo

- [ ] Del paso anterior al siguiente se llega con un toque, sin conocer URLs.
- [ ] Después de cada acción, la persona ve qué pasó y qué sigue, y **quién** tiene que hacer lo próximo.
- [ ] Ninguna pantalla vacía sin salida (`05`, principio 5).
- [ ] Interrupciones: registro, confirmación de correo, sesión vencida, volver atrás — el flujo se retoma donde estaba y completa la acción pendiente (`src/lib/accionesPendientes.ts`).
- [ ] Errores del servidor llegan como mensaje accionable (los de `src/lib/errores.ts`), no como pantalla de error de Next.

## 8. Consistencia entre superficies

- [ ] El mismo dato se ve igual en todas partes: ficha, fixture, tabla, inicio, perfil, notificación (marcador, estado del resultado, fecha vigente, estado del torneo).
- [ ] Lo provisorio se distingue de lo firme en **todas** las superficies donde aparece (D-60, `05` sección 5).
- [ ] Lo restringido (perfil privado, torneo no listado, borrador) no se filtra por ninguna superficie: búsqueda, sitemap, perfil del organizador, plantel público, estadísticas.

## 9. Cobertura de pruebas

- [ ] Cada criterio de aceptación tiene una prueba que lo ejercita (unitaria del servicio, integración si toca la base de verdad, e2e si depende de la navegación).
- [ ] Las reglas de concurrencia, atomicidad y permisos tienen prueba **de integración** (los mocks no las demuestran).
- [ ] Cada pantalla del flujo la abre al menos un e2e (la trazabilidad lista las que no).
