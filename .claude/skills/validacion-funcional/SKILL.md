---
name: validacion-funcional
description: Validación funcional de INVICTA — verifica que cada caso de uso haga lo que la documentación dice (criterios de aceptación del backlog y reglas D-nn), identifica gaps funcionales (lo que falta, está a medias, no se puede alcanzar, viola una regla o no tiene prueba) y evalúa de punta a punta todos los flujos por actor, con sus bifurcaciones, permisos, estados, efectos y casos especiales. Usar cuando se pida validar, auditar o probar funcionalidad, buscar gaps o huecos funcionales, revisar flujos o recorridos, chequear cobertura de casos de uso, decidir si algo está listo para usuarios, o antes de dar por terminado un ticket o una rama.
---

# Validación funcional — INVICTA

Responde tres preguntas, en este orden:

1. **¿Funciona?** — cada caso de uso cumple sus criterios de aceptación y sus reglas de negocio.
2. **¿Qué falta?** — gaps funcionales: lo que la documentación promete y el producto no da, o da a medias.
3. **¿Se puede recorrer?** — cada flujo de cada actor se completa de punta a punta, con sus bifurcaciones y sus casos especiales, sin callejones sin salida.

Lo visual (contraste, estética, tono) **no** es de este skill: es de
`revision-diseno`. Acá un texto importa sólo si miente sobre lo que pasó o
deja a la persona sin saber qué hacer.

## Fuentes de verdad (en este orden)

1. `docs/documentacion/06-reglas-negocio-y-decisiones-pendientes.md` — manda ante cualquier conflicto. Cada regla tiene su `D-nn`.
2. `docs/documentacion/11-backlog-detallado.md` — los **criterios de aceptación** de cada ticket (`Dado / cuando / entonces`). Son el oráculo más preciso que hay: cada uno es un caso de prueba ya escrito.
3. `docs/documentacion/02-casos-de-uso.md` — flujo principal, alternativos, precondiciones y reglas de cada `UC-nn`; la matriz caso de uso ↔ actor (sección 3).
4. `docs/documentacion/05-flujos-ux-user-journeys.md` — recorridos por actor (sección 4) y **casos especiales** (sección 5).
5. `docs/documentacion/04-catalogo-enumeraciones.md` — estados y transiciones válidas de cada entidad (sección 4).
6. `docs/documentacion/01-arquitectura-funcional-y-actores.md`, 4.4 — qué cubre cada actor y qué **no**.
7. `docs/documentacion/07-roadmap-funcional.md` — qué es MVP y qué no. Un caso fuera de fase no es un gap.
8. `docs/documentacion/10-especificacion-tecnica.md` — errores tipados (sección 8), permisos, tareas programadas.
9. `docs/contexto/puntos-abiertos-pendientes-de-desarrollo.md` — gaps **ya conocidos**. No redescubrirlos como novedad: confirmar si siguen abiertos y citarlos.

No hace falta leerlos enteros: abrir la sección del caso de uso o del flujo
que se valida. Leer siempre las dos referencias del skill:

- [`referencias/flujos.md`](referencias/flujos.md) — el catálogo de **todos** los flujos (F-01…F-18) con sus pasos, pantallas, rutas, servicios, bifurcaciones y casos especiales.
- [`referencias/checklist.md`](referencias/checklist.md) — qué verificar en cada paso, la taxonomía de gaps y las severidades.

## 1. Delimitar el alcance

Anotarlo al principio del informe:

- **Una rama / un cambio** → `git diff --name-only origin/main...HEAD -- src`; de ahí, qué servicios y rutas cambiaron, qué `UC-nn` tocan y **qué flujos de `flujos.md` los atraviesan**. Se validan esos flujos enteros, no sólo el archivo tocado: un gap típico de un cambio es romper el paso siguiente.
- **Un caso de uso o ticket** → su `UC-nn` en `02`, su ticket en `11` y los flujos que lo incluyen.
- **Un flujo** → su entrada en `flujos.md`, de punta a punta, con todas sus bifurcaciones.
- **Toda la aplicación** → los 18 flujos. Priorizar: F-11 (carga de resultados, el más frecuente), F-04 (armado y publicación), F-07 (inscripción), F-01 (adquisición), F-12 (confirmar/disputar).

## 2. Trazabilidad automática (siempre)

```bash
node .claude/skills/validacion-funcional/scripts/trazabilidad.mjs --salida .validacion-funcional
# acotado: --uc UC-24,UC-25   o   --dominio inscripciones
```

Cruza los casos de uso de `02` (con la fase de `07`) contra servicios,
rutas de API, pantallas, quién llama a cada ruta y qué pruebas los cubren.
Deja `trazabilidad.md` / `.json` con la matriz y los **candidatos** a gap:

- casos del MVP sin servicio, sin pantalla o sin pruebas;
- rutas de escritura que ninguna pantalla llama (funcionalidad inalcanzable);
- llamadas a `/api/...` sin ruta (404 garantizado);
- rutas que no pasan por un servicio; servicios que nadie usa; servicios sin test unitario;
- pantallas que ningún e2e abre; marcas `TODO`/`FIXME`;
- casos fuera del MVP que igual tienen código (se adelantó, o el roadmap quedó viejo).

El vínculo se hace por las menciones `UC-nn` y por la cadena pantalla →
`/api` → ruta → servicio. **Todo es candidato**: confirmar con `grep` y
leyendo el código antes de reportar. "Trazado" significa que hay piezas,
no que funcionen: eso lo deciden los pasos 4 y 5.

## 3. Correr la red automática

```bash
npm test                    # unitarias (no necesitan base)
npm run test:integracion    # contra Postgres real: necesita DATABASE_URL en .env
npm run pretest:e2e && npm run test:e2e   # punta a punta (ver test/e2e/README.md)
```

Anotar qué corrió, qué no y por qué (sin `.env` no hay integración ni
e2e: decirlo, no omitirlo). Una prueba en rojo es un hallazgo: leer si es
la prueba o el producto. Si sólo se valida un dominio, filtrar
(`npx vitest run src/services/inscripciones`).

## 4. Validar funcionalidad, caso por caso

Para cada caso de uso del alcance, armar su **matriz de criterios**:

1. Juntar los oráculos: los `Dado / cuando / entonces` del ticket en `11`, el flujo principal y los alternativos de `02`, y las reglas `D-nn` que ese caso cita.
2. Para cada uno, **encontrar dónde se cumple** en el código (`servicio.ts:línea` — la validación, la transición, el `crearError`) y **qué prueba lo demuestra** (`archivo.test.ts` › nombre del test).
3. Clasificarlo:

| Estado                 | Significa                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------- |
| ✅ cumplido y probado  | Está en el código y una prueba lo ejercita                                         |
| 🟡 cumplido sin prueba | Está en el código, ninguna prueba lo fija — puede romperse sin que nadie se entere |
| 🟠 parcial             | Cubre el camino feliz y no el alternativo, o una parte de la regla                 |
| ❌ no cumplido         | No está, o el código hace otra cosa                                                |
| ⛔ contradicho         | El código hace lo contrario de la regla                                            |
| ❓ ambiguo             | La documentación se contradice o no alcanza: es una **pregunta**, no un error      |

Mirar siempre, además de lo que el criterio dice: **permisos** (cada actor
de `01` 4.4 que puede y cada uno que no — incluido el colaborador de otro
torneo y el DT), **estado** (qué pasa si se invoca en cada estado del
torneo/partido/inscripción de `04`), **entradas inválidas**,
**idempotencia** (repetir el pedido) y **concurrencia** (dos a la vez). El
checklist detalla cada dimensión.

Cuando una duda sólo se resuelve ejecutando, **escribir una prueba**, no
suponer (ver 5.3).

## 5. Evaluar los flujos de punta a punta

Cada flujo de `flujos.md` se recorre **paso a paso**, y en cada paso se
verifica la cadena entera:

```
pantalla (page.tsx) → control (botón/form) → /api/... → route.ts → servicio → base
     ↑                                                                    ↓
 siguiente paso ← redirect / mensaje / estado nuevo ← efectos (notificación, tabla, seguimiento)
```

### 5.1 Qué preguntar en cada paso

- **Entrada**: ¿se llega a esta pantalla desde el paso anterior con un toque, o hay que saber la URL?
- **Precondición**: si no se cumple (sin sesión, sin permiso, estado equivocado), ¿qué ve la persona? ¿un motivo y una salida, o un error genérico / pantalla en blanco?
- **Acción**: ¿el control manda lo que la pantalla muestra? ¿la ruta llama al servicio correcto con esos datos?
- **Resultado**: ¿el estado queda como dice `04`? ¿se dispararon los efectos (notificación, recálculo de tabla, seguimiento automático, historial)?
- **Salida**: ¿la persona sabe qué pasó y qué sigue? ¿quién tiene que hacer el próximo paso y se entera?
- **Retorno**: si el flujo se interrumpió (registro a mitad, correo de confirmación), ¿vuelve al lugar y **completa la acción** pendiente (`05`, 4.1)?

### 5.2 Bifurcaciones y casos especiales

Recorrer **cada rama** del diagrama del flujo, no sólo la feliz, y cada
caso especial de `05` sección 5 que el flujo toca (están listados en cada
flujo de `flujos.md`). Agregar siempre:

- el mismo flujo **con el actor equivocado** (debe frenarse con motivo);
- el flujo **interrumpido a la mitad** y retomado (otra pestaña, otro día, sesión vencida);
- el flujo **repetido** (doble toque, volver atrás y reenviar);
- el flujo **con datos en el borde** (cupo lleno, torneo relámpago, cero equipos, división nueva, equipo sin plantel).

### 5.3 Cómo ejecutarlo

Elegir el medio más barato que responda la pregunta:

1. **Lectura encadenada del código** — siempre. Seguir el `fetch` del componente a la ruta, al servicio, a sus efectos. Muchas roturas de flujo se ven acá (un `redirect` a una ruta que no existe, un efecto que no se dispara, un estado que no habilita el paso siguiente).
2. **Prueba de integración del flujo** — para reglas, estados, efectos y concurrencia contra Postgres real. Encadenar los servicios del flujo con los ayudantes de `test/integracion/_escenarios.ts` (`crearUsuarioDePrueba`, `crearTorneoDePrueba`, `inscribirEquipos`, `generarYConfirmarFixture`) en `test/integracion/vf-<flujo>.integration.test.ts`, y correr `npm run test:integracion -- vf-<flujo>`.
3. **Prueba e2e del flujo** — para lo que sólo se ve en el navegador: que el botón exista, lleve a donde tiene que llevar y la pantalla siguiente se arme. Usar el escenario sembrado (`leerEscenario()`) y las sesiones de `test/e2e/_sesion.ts` (`titularId`, `capitanId`, `colaboradorId`, `ajenoId`), en `test/e2e/vf-<flujo>.spec.ts`, y correr `npx playwright test vf-<flujo> --trace off` después de `npm run pretest:e2e`.

Las pruebas `vf-*` que se escriban durante la validación **son
evidencia**: citarlas en el informe. Al terminar, preguntar si se
conservan como regresión (renombrándolas sin el prefijo) o se borran; no
commitearlas sin que lo digan.

### 5.4 Resultado por flujo

Para cada flujo, una tabla de pasos con su veredicto (✅ / ⚠️ / ❌), la
evidencia y, si se cortó, **dónde y por qué**. Un flujo vale lo que su
peor paso: si un paso es ❌, el flujo está roto aunque los demás anden.

## 6. Consolidar los gaps

Clasificar cada hallazgo con la taxonomía del checklist (faltante,
parcial, inalcanzable, callejón sin salida, regla violada, permiso,
estado/transición, efecto faltante, integridad, retorno perdido, sin
prueba) y la severidad (bloqueante / alta / media / baja). Cruzar contra
`puntos-abiertos-pendientes-de-desarrollo.md`: si ya estaba, decir "ya
conocido (#n)" y si sigue igual, empeoró o se cerró.

## 7. Informe

En español, guardado en `.validacion-funcional/informe-validacion.md`
además de mostrarlo:

```markdown
# Validación funcional — <alcance> — <fecha>

**Veredicto:** listo / listo con gaps menores / no listo — una línea de por qué.
**Cobertura:** casos de uso y flujos validados; qué pruebas corrieron (unit/integración/e2e) y cuáles no, y por qué; qué se verificó leyendo código y qué ejecutando.

## Gaps funcionales

### Bloqueantes

1. **<título corto>** — <tipo de gap> · UC-nn · F-nn paso n
   Qué pasa: … (con la evidencia: `servicio.ts:42`, la prueba que falla, la respuesta obtenida).
   Qué debería pasar: el criterio o la regla de origen (`11` T15 / `06` D-60 / `02` UC-31 alt. 2).
   A quién afecta y cuándo: actor y situación real.
   Arreglo propuesto: concreto — qué servicio, qué validación, qué pantalla.

### Altos

### Medios

### Bajos

### Preguntas (documentación ambigua o contradictoria)

## Flujos

| Flujo                       | Actor     | Resultado | Paso que falla | Gaps |
| --------------------------- | --------- | --------- | -------------- | ---- |
| F-01 Visitante → registrado | Visitante | ✅/⚠️/❌  | —              | n    |

(y debajo, la tabla de pasos de cada flujo con ⚠️ o ❌)

## Cobertura por caso de uso

| UC  | Criterios | ✅  | 🟡  | 🟠  | ❌  | ⛔  | ❓  |
| --- | --------- | --- | --- | --- | --- | --- | --- |

## Lo que está sólido

Dos o tres cosas que funcionan bien y conviene no romper (con su prueba).

## Pruebas escritas durante la validación

`test/.../vf-*.ts` — qué demuestran y si se recomienda conservarlas.
```

Reglas del informe:

- **Cada gap con evidencia** (archivo:línea, prueba, respuesta) **y con su regla de origen**. Sin regla escrita es una sugerencia: va en "Bajos" diciendo que lo es.
- **Distinguir "no existe" de "no lo encontré"**: antes de decir que algo falta, buscarlo por el verbo, por la entidad y por el estado (`grep -rn "disputed" src/services`).
- Un caso fuera de fase en `07` no es un gap. Si tiene código igual, mencionarlo aparte.
- Agrupar el mismo problema en varios lugares en un solo gap con todos los lugares.
- Si la documentación parece equivocada frente a un código razonable, es una **pregunta**, no un error.

## 8. Arreglar (sólo si se pidió)

Empezar por los bloqueantes. La regla de negocio va en el servicio, no
en la pantalla ni en la ruta (`10`, 2.1); los errores con `crearError` de
`src/lib/errores.ts`; los permisos con la función compartida de
`src/lib/permisos.ts`. Cada arreglo lleva la prueba que lo demuestra (la
`vf-*` que lo encontró sirve). Correr `npm run verify` y volver a pasar
la trazabilidad para mostrar el antes y el después.
