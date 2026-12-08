#!/usr/bin/env node
/**
 * Matriz de trazabilidad funcional: cruza lo que la documentación dice que
 * el producto hace (los casos de uso de `02`) con lo que el código tiene
 * (servicios, rutas de API, pantallas, quién las llama) y con lo que las
 * pruebas cubren (unitarias, integración, e2e). Lo que no cierra es un
 * **candidato a gap funcional**: hay que confirmarlo leyendo el código
 * antes de reportarlo.
 *
 * Uso:
 *   node .claude/skills/validacion-funcional/scripts/trazabilidad.mjs \
 *     [--salida .validacion-funcional] [--uc UC-24,UC-25] [--dominio inscripciones]
 *
 * Deja `trazabilidad.md` y `trazabilidad.json` en `--salida`. No falla
 * nunca por hallazgos: es un relevamiento, no una puerta.
 *
 * Cómo vincula cada pieza con un caso de uso: por las menciones `UC-nn`
 * en el código (servicios, rutas y pantallas las llevan en su
 * comentario de cabecera) y por la cadena pantalla → `/api/...` → ruta →
 * servicio. Un caso de uso sin ninguna mención no está necesariamente
 * sin implementar: puede que la mención falte. Por eso el informe dice
 * "sin rastro", no "no existe".
 */
import { readFileSync, readdirSync, statSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep, basename, dirname } from 'node:path';

const RAIZ = process.cwd();

function argumento(nombre, porDefecto) {
  const i = process.argv.indexOf(`--${nombre}`);
  if (i === -1) return porDefecto;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
}

const salida = String(argumento('salida', '.validacion-funcional'));
const filtroUc = argumento('uc', null)
  ? String(argumento('uc'))
      .split(',')
      .map((s) => s.trim().toUpperCase())
  : null;
const filtroDominio = argumento('dominio', null);

const rel = (p) => relative(RAIZ, p).split(sep).join('/');
const leer = (p) => readFileSync(p, 'utf8');

function archivos(dir, filtro = () => true) {
  if (!existsSync(dir)) return [];
  const res = [];
  for (const nombre of readdirSync(dir)) {
    if (nombre === 'node_modules' || nombre.startsWith('.')) continue;
    const p = join(dir, nombre);
    if (statSync(p).isDirectory()) res.push(...archivos(p, filtro));
    else if (filtro(p)) res.push(p);
  }
  return res;
}

const esTest = (p) => /\.(test|spec)\.tsx?$/.test(p);
const esTs = (p) => /\.tsx?$/.test(p);
const ucsEn = (texto) => [...new Set(texto.match(/UC-\d{2}/g) ?? [])].sort();

// ── 1. Casos de uso documentados ─────────────────────────────────────────
const DOC_UC = join(RAIZ, 'docs/documentacion/02-casos-de-uso.md');
const casos = new Map();
{
  const texto = leer(DOC_UC);
  let dominio = '';
  for (const linea of texto.split('\n')) {
    const d = linea.match(/^## Dominio (D\d+) — (.+)$/);
    if (d) dominio = `${d[1]} ${d[2].replace(/\*\(.*?\)\*/g, '').trim()}`;
    const m = linea.match(/^### (UC-\d{2}) — (.+)$/);
    if (m) {
      const titulo = m[2].trim();
      const futura = /\*\((fase futura|fase 2)\)\*/i.test(titulo) || /fase futura/i.test(dominio);
      casos.set(m[1], {
        uc: m[1],
        titulo: titulo.replace(/\s*\*\(.*?\)\*\s*/g, '').trim(),
        dominio,
        fase: futura ? (/fase 2/i.test(titulo) ? 'fase 2' : 'fase futura') : 'MVP',
        servicios: [],
        rutasApi: [],
        pantallas: [],
        tests: { unitarios: [], integracion: [], e2e: [] },
      });
    }
  }
  // UC-48..50 sólo aparecen en el resumen de D12 (fase futura).
  for (const uc of ['UC-48', 'UC-49', 'UC-50']) {
    if (!casos.has(uc) && texto.includes(uc)) {
      casos.set(uc, {
        uc,
        titulo: 'Administración de plataforma',
        dominio: 'D12 Administración de Plataforma',
        fase: 'fase futura',
        servicios: [],
        rutasApi: [],
        pantallas: [],
        tests: { unitarios: [], integracion: [], e2e: [] },
      });
    }
  }
}

// La fase que manda es la del roadmap (`07`): `02` marca "fase futura" sólo
// en el título, y varios casos se movieron después (D-94 metió seis al MVP;
// UC-05 y el score siguen afuera aunque `02` no lo diga).
const DOC_ROADMAP = join(RAIZ, 'docs/documentacion/07-roadmap-funcional.md');
if (existsSync(DOC_ROADMAP)) {
  const texto = leer(DOC_ROADMAP);
  const seccion = (inicio, fin) => {
    const a = texto.indexOf(inicio);
    if (a === -1) return '';
    const b = fin ? texto.indexOf(fin, a + 1) : -1;
    return texto.slice(a, b === -1 ? undefined : b);
  };
  const mvp = seccion('## 3. MVP', '### 3.1')
    .split('\n')
    .filter((l) => l.startsWith('| **D'));
  const enMvp = new Set(mvp.flatMap((l) => l.match(/UC-\d{2}/g) ?? []));
  const etapa2 = new Set(seccion('## 4. Evolución posterior', '## 5.').match(/UC-\d{2}/g) ?? []);
  const etapa3 = new Set(seccion('## 5. Comunidad y reputación', '## 6.').match(/UC-\d{2}/g) ?? []);
  if (enMvp.size) {
    for (const c of casos.values()) {
      if (enMvp.has(c.uc)) c.fase = 'MVP';
      else if (etapa3.has(c.uc)) c.fase = '3ª etapa';
      else if (etapa2.has(c.uc)) c.fase = '2ª etapa';
      // `02` lo da por MVP y `07` no lo nombra: se valida como MVP y se avisa.
      else if (c.fase === 'MVP') c.notaFase = 'no figura en `07`';
    }
  }
}

// ── 2. Servicios ─────────────────────────────────────────────────────────
const DIR_SERV = join(RAIZ, 'src/services');
const servicios = archivos(
  DIR_SERV,
  (p) => esTs(p) && !esTest(p) && !basename(p).startsWith('_'),
).map((p) => {
  const texto = leer(p);
  const dominio = rel(dirname(p)).split('/').pop();
  const nombre = basename(p).replace(/\.tsx?$/, '');
  const testUnit = join(dirname(p), `${nombre}.test.ts`);
  return {
    archivo: rel(p),
    modulo: `@/services/${dominio}/${nombre}`,
    dominio,
    nombre,
    ucs: ucsEn(texto),
    tieneTestUnitario: existsSync(testUnit),
    consumidores: [],
    testsIntegracion: [],
  };
});
const servicioPorModulo = new Map(servicios.map((s) => [s.modulo, s]));

// ── 3. Rutas de API y pantallas, y quién importa qué servicio ────────────
const DIR_APP = join(RAIZ, 'src/app');
const DIR_COMP = join(RAIZ, 'src/components');
const fuentesUi = [
  ...archivos(DIR_APP, (p) => esTs(p) && !esTest(p)),
  ...archivos(DIR_COMP, (p) => esTs(p) && !esTest(p)),
];

function rutaDeArchivo(p, tipo) {
  // src/app/torneo/[id]/(publico)/page.tsx -> /torneo/[id]
  let r = rel(dirname(p)).replace(/^src\/app/, '');
  r = r.replace(/\/\([^/]+\)/g, '');
  if (tipo === 'api') return r || '/';
  return r || '/';
}

const importsDeServicio = (texto) =>
  [...texto.matchAll(/from\s+['"](@\/services\/[a-zA-Z0-9_/]+)['"]/g)].map((m) => m[1]);

const rutasApi = [];
const pantallas = [];
for (const p of fuentesUi) {
  const texto = leer(p);
  const imp = importsDeServicio(texto);
  const esApi = rel(p).startsWith('src/app/api/') && basename(p) === 'route.ts';
  const esPagina = basename(p) === 'page.tsx';
  if (esApi) {
    const metodos = [
      ...texto.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)/g),
    ].map((m) => m[1]);
    rutasApi.push({
      archivo: rel(p),
      ruta: rutaDeArchivo(p, 'api'),
      metodos,
      servicios: imp,
      ucs: ucsEn(texto),
      llamadaDesde: [],
    });
  } else if (esPagina) {
    pantallas.push({
      archivo: rel(p),
      ruta: rutaDeArchivo(p, 'page'),
      servicios: imp,
      ucs: ucsEn(texto),
      e2e: [],
    });
  }
  for (const m of imp) {
    const s = servicioPorModulo.get(m);
    if (s) s.consumidores.push(rel(p));
  }
}

// Una pantalla "usa" las UC de los archivos de su carpeta (paneles, acciones, _datos).
for (const pant of pantallas) {
  const dir = join(RAIZ, dirname(pant.archivo));
  for (const p of readdirSync(dir).map((n) => join(dir, n))) {
    if (statSync(p).isFile() && esTs(p) && !esTest(p) && rel(p) !== pant.archivo) {
      const t = leer(p);
      pant.ucs = [...new Set([...pant.ucs, ...ucsEn(t)])].sort();
      pant.servicios = [...new Set([...pant.servicios, ...importsDeServicio(t)])];
    }
  }
}

// Componentes compartidos: qué pantallas los importan (directo o a través
// de otro componente), para atribuirles las rutas que llama el componente.
const importadoresDe = new Map(); // archivo -> [archivos que lo importan]
for (const p of fuentesUi) {
  const texto = leer(p);
  for (const m of texto.matchAll(
    /from\s+['"](@\/components\/[a-zA-Z0-9_/]+|\.{1,2}\/[a-zA-Z0-9_/.]+)['"]/g,
  )) {
    let destino;
    if (m[1].startsWith('@/')) destino = join(RAIZ, 'src', m[1].slice(2));
    else destino = join(dirname(p), m[1]);
    for (const ext of ['.tsx', '.ts', '/index.tsx', '/index.ts']) {
      if (existsSync(destino + ext)) {
        const clave = rel(destino + ext);
        if (!importadoresDe.has(clave)) importadoresDe.set(clave, []);
        importadoresDe.get(clave).push(rel(p));
        break;
      }
    }
  }
}
/** Las pantallas (page.tsx) que terminan mostrando este archivo, hasta 4 saltos. */
function pantallasQueUsan(archivo, visto = new Set(), salto = 0) {
  if (visto.has(archivo) || salto > 4) return [];
  visto.add(archivo);
  const res = [];
  const dir = dirname(archivo);
  const pagEnDir = pantallas.find((x) => dirname(x.archivo) === dir);
  if (basename(archivo) === 'page.tsx') res.push(archivo);
  else if (pagEnDir && !archivo.startsWith('src/components/')) res.push(pagEnDir.archivo);
  for (const imp of importadoresDe.get(archivo) ?? [])
    res.push(...pantallasQueUsan(imp, visto, salto + 1));
  return [...new Set(res)];
}

// Quién llama a cada ruta de API: cualquier literal '/api/...' fuera de src/app/api.
const llamadas = [];
for (const p of fuentesUi) {
  if (rel(p).startsWith('src/app/api/')) continue;
  const texto = leer(p);
  for (const m of texto.matchAll(/['"`](\/api\/[a-zA-Z0-9/_\-]+)/g))
    llamadas.push({ desde: rel(p), ruta: m[1] });
}
for (const r of rutasApi) {
  const patron = new RegExp(
    '^' + r.ruta.replace(/\[[^\]]+\]/g, '[^/]+').replace(/\//g, '\\/') + '\\/?$',
  );
  r.llamadaDesde = [...new Set(llamadas.filter((l) => patron.test(l.ruta)).map((l) => l.desde))];
}

// ── 4. Pruebas ───────────────────────────────────────────────────────────
const testsUnit = archivos(join(RAIZ, 'src'), esTest);
const testsInt = archivos(join(RAIZ, 'test/integracion'), esTest);
const testsE2e = archivos(join(RAIZ, 'test/e2e'), esTest);

for (const s of servicios) {
  s.testsIntegracion = testsInt
    .filter((t) => leer(t).includes(s.modulo) || new RegExp(`\\b${s.nombre}\\b`).test(leer(t)))
    .map(rel);
}

// E2E: qué rutas de pantalla aparecen en los specs (`/torneo/${...}/gestionar/fixture`).
const textoE2e = testsE2e.map((t) => ({ archivo: rel(t), texto: leer(t) }));
for (const pant of pantallas) {
  const segmentos = pant.ruta.split('/').filter(Boolean);
  const fijos = segmentos.filter((s) => !s.startsWith('['));
  const patron =
    pant.ruta === '/'
      ? /goto\(\s*['"`]\/['"`]/
      : new RegExp(
          segmentos
            .map((s) => (s.startsWith('[') ? '[^/\'"`]+' : s.replace(/[-]/g, '\\-')))
            .join('\\/') + '(?![a-z\\-])',
        );
  // Además de la ruta escrita entera, cuenta como abierta si el spec arma
  // la ruta por partes (`${base}/${seccion}` sobre una lista de
  // secciones): todos sus segmentos fijos aparecen como texto en el
  // mismo archivo. Es más permisivo, pero sin esto cada sección que se
  // recorre con un `for` figuraba como "sin e2e".
  const segmentoComoTexto = (seg) => new RegExp(`['"\`/]${seg.replace(/[-]/g, '\\-')}['"\`/]`);
  const armadaPorPartes = (texto) =>
    fijos.length > 0 &&
    fijos.every((seg) => segmentoComoTexto(seg).test(texto)) &&
    texto.includes('goto(');
  pant.e2e =
    fijos.length || pant.ruta === '/'
      ? textoE2e
          .filter((t) => patron.test(t.texto) || armadaPorPartes(t.texto))
          .map((t) => t.archivo)
      : [];
}

// ── 5. Volcar a los casos de uso ─────────────────────────────────────────
// Un servicio hereda los UC de las rutas que lo exponen (muchos servicios
// citan el ticket `T29` y es la ruta la que cita `UC-32`).
for (const r of rutasApi)
  for (const m of r.servicios) {
    const s = servicioPorModulo.get(m);
    if (s) s.ucs = [...new Set([...s.ucs, ...r.ucs])].sort();
  }
// Una pantalla hereda los UC de las rutas que llaman sus archivos o los
// componentes que muestra.
for (const r of rutasApi) {
  const ucsRuta = new Set(r.ucs);
  for (const m of r.servicios) servicioPorModulo.get(m)?.ucs.forEach((u) => ucsRuta.add(u));
  r.pantallas = [...new Set(r.llamadaDesde.flatMap((a) => pantallasQueUsan(a)))]
    .map((a) => pantallas.find((x) => x.archivo === a)?.ruta)
    .filter(Boolean);
  for (const a of r.llamadaDesde.flatMap((x) => pantallasQueUsan(x))) {
    const pant = pantallas.find((x) => x.archivo === a);
    if (pant) pant.ucs = [...new Set([...pant.ucs, ...ucsRuta])].sort();
  }
}
for (const s of servicios) for (const uc of s.ucs) casos.get(uc)?.servicios.push(s.archivo);
for (const r of rutasApi) {
  const ucs = new Set(r.ucs);
  for (const m of r.servicios) servicioPorModulo.get(m)?.ucs.forEach((u) => ucs.add(u));
  for (const uc of ucs) casos.get(uc)?.rutasApi.push(r.ruta);
}
for (const pant of pantallas) {
  const ucs = new Set(pant.ucs);
  for (const m of pant.servicios) servicioPorModulo.get(m)?.ucs.forEach((u) => ucs.add(u));
  for (const uc of ucs) casos.get(uc)?.pantallas.push(pant.ruta);
}
for (const t of testsUnit)
  for (const uc of ucsEn(leer(t))) casos.get(uc)?.tests.unitarios.push(rel(t));
for (const t of testsInt)
  for (const uc of ucsEn(leer(t))) casos.get(uc)?.tests.integracion.push(rel(t));
for (const t of testsE2e) for (const uc of ucsEn(leer(t))) casos.get(uc)?.tests.e2e.push(rel(t));
// Los tests de integración y e2e también cubren un UC si ejercitan su servicio o su pantalla.
for (const c of casos.values()) {
  for (const sArch of c.servicios) {
    const s = servicios.find((x) => x.archivo === sArch);
    if (s) c.tests.integracion.push(...s.testsIntegracion);
    if (s?.tieneTestUnitario) c.tests.unitarios.push(s.archivo.replace(/\.tsx?$/, '.test.ts'));
  }
  for (const ruta of c.pantallas) {
    const p = pantallas.find((x) => x.ruta === ruta);
    if (p) c.tests.e2e.push(...p.e2e);
  }
  for (const k of ['servicios', 'rutasApi', 'pantallas']) c[k] = [...new Set(c[k])].sort();
  for (const k of Object.keys(c.tests)) c.tests[k] = [...new Set(c.tests[k])].sort();
}

// Pistas para los casos sin mención `UC-nn`: servicios o pantallas cuyo
// nombre comparte una palabra significativa con el título del caso de uso.
const GENERICAS = new Set([
  'consultar',
  'actualizar',
  'calcular',
  'equipo',
  'torneo',
  'perfil',
  'publico',
  'público',
  'gestionar',
  'creado',
  'tercero',
  'dejar',
  'seguir',
  'internos',
  'partido',
  'plataforma',
  'jugador',
  'jugadores',
  'administracion',
]);
const sinTilde = (x) =>
  x
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
for (const c of casos.values()) {
  c.pistas = [];
  if (c.servicios.length || c.pantallas.length) continue;
  const palabras = sinTilde(c.titulo)
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 5 && !GENERICAS.has(w))
    .map((w) => w.slice(0, Math.max(5, w.length - 2)));
  const candidatos = [
    ...servicios.map((s) => s.archivo),
    ...pantallas.map((p) => p.archivo),
    ...rutasApi.map((r) => r.archivo),
  ];
  c.pistas = candidatos.filter((a) => palabras.some((w) => sinTilde(a).includes(w)));
}

function estado(c) {
  if (c.fase !== 'MVP') return c.servicios.length ? 'fuera de fase, con código' : 'fuera de fase';
  const tieneBack = c.servicios.length > 0;
  const tieneUi = c.pantallas.length > 0;
  if (!tieneBack && !tieneUi) return 'sin rastro';
  if (!tieneBack) return 'sólo pantalla';
  if (!tieneUi) return 'sin pantalla';
  if (!c.tests.unitarios.length && !c.tests.integracion.length) return 'sin pruebas';
  return 'trazado';
}
for (const c of casos.values()) c.estado = estado(c);

// ── 6. Candidatos a gap ──────────────────────────────────────────────────
const RUTAS_DE_SISTEMA = /^\/api\/(tareas|salud)\b|^\/api\/acceso\/confirmar|^\/api\/sesion$/;
const gaps = {
  casosSinRastro: [...casos.values()].filter((c) =>
    ['sin rastro', 'sólo pantalla', 'sin pantalla'].includes(c.estado),
  ),
  // Fuera del MVP según `07` pero con código: o se adelantó (decirlo) o el roadmap quedó viejo.
  fueraDeFaseConCodigo: [...casos.values()].filter(
    (c) => c.fase !== 'MVP' && (c.servicios.length || c.pistas.length),
  ),
  // Sin consumidor en la UI ni en otro servicio (las tareas programadas y
  // los ayudantes internos sí cuentan como consumidores).
  serviciosSinConsumidor: servicios.filter(
    (s) =>
      s.consumidores.length === 0 &&
      !archivos(DIR_SERV, (p) => esTs(p) && !esTest(p) && rel(p) !== s.archivo).some((p) =>
        new RegExp(`['"](@/services/${s.dominio}/|\\.\\.?/(?:${s.dominio}/)?)${s.nombre}['"]`).test(
          leer(p),
        ),
      ),
  ),
  serviciosSinTestUnitario: servicios.filter((s) => !s.tieneTestUnitario),
  rutasSinLlamador: rutasApi.filter(
    (r) =>
      r.llamadaDesde.length === 0 &&
      !RUTAS_DE_SISTEMA.test(r.ruta) &&
      r.metodos.some((m) => m !== 'GET'),
  ),
  llamadasSinRuta: llamadas.filter((l) => {
    return !rutasApi.some((r) =>
      new RegExp('^' + r.ruta.replace(/\[[^\]]+\]/g, '[^/]+').replace(/\//g, '\\/') + '\\/?$').test(
        l.ruta,
      ),
    );
  }),
  rutasSinServicio: rutasApi.filter(
    (r) => r.servicios.length === 0 && !RUTAS_DE_SISTEMA.test(r.ruta),
  ),
  pantallasSinE2e: pantallas.filter((p) => p.e2e.length === 0),
  pendientesEnCodigo: [],
};
for (const p of [...archivos(join(RAIZ, 'src'), (x) => esTs(x) && !esTest(x))]) {
  leer(p)
    .split('\n')
    .forEach((linea, i) => {
      if (
        /\b(TODO|FIXME|XXX|HACK)\b/.test(linea) ||
        /no implementad[oa]|sin implementar|not implemented/i.test(linea)
      )
        gaps.pendientesEnCodigo.push({
          lugar: `${rel(p)}:${i + 1}`,
          texto: linea.trim().slice(0, 140),
        });
    });
}

// ── 7. Filtros y salida ──────────────────────────────────────────────────
let lista = [...casos.values()];
if (filtroUc) lista = lista.filter((c) => filtroUc.includes(c.uc));
if (filtroDominio)
  lista = lista.filter(
    (c) =>
      c.dominio.toLowerCase().includes(String(filtroDominio).toLowerCase()) ||
      c.servicios.some((s) => s.includes(`/${filtroDominio}/`)),
  );

mkdirSync(salida, { recursive: true });
writeFileSync(
  join(salida, 'trazabilidad.json'),
  JSON.stringify(
    { generado: new Date().toISOString(), casos: lista, servicios, rutasApi, pantallas, gaps },
    null,
    2,
  ),
);

const ICONO = {
  trazado: '✅',
  'sin pruebas': '⚠️',
  'sin pantalla': '⚠️',
  'sólo pantalla': '⚠️',
  'sin rastro': '❌',
  'fuera de fase': '⏭',
  'fuera de fase, con código': '⏭',
};
const md = [];
md.push(`# Trazabilidad funcional — ${new Date().toISOString().slice(0, 10)}`, '');
md.push(
  `Casos de uso: ${lista.length} · servicios: ${servicios.length} · rutas de API: ${rutasApi.length} · pantallas: ${pantallas.length} · tests: ${testsUnit.length} unitarios, ${testsInt.length} de integración, ${testsE2e.length} e2e`,
  '',
);
md.push(
  '> Todo lo de abajo es **candidato**. Confirmar leyendo el código antes de reportarlo como gap.',
  '',
);
md.push('## Matriz caso de uso ↔ código ↔ pruebas', '');
md.push(
  '| UC | Caso de uso | Fase | Estado | Servicios | Rutas API | Pantallas | Unit | Integ | E2E |',
);
md.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
const corto = (xs, n = 3) =>
  xs.length
    ? xs
        .slice(0, n)
        .map((x) => '`' + x.replace(/^src\/services\//, '') + '`')
        .join('<br>') + (xs.length > n ? ` +${xs.length - n}` : '')
    : '—';
for (const c of lista) {
  md.push(
    `| ${c.uc} | ${c.titulo} | ${c.fase}${c.notaFase ? ` (${c.notaFase})` : ''} | ${ICONO[c.estado] ?? ''} ${c.estado} | ${corto(c.servicios)} | ${corto(c.rutasApi)} | ${corto(c.pantallas)} | ${c.tests.unitarios.length} | ${c.tests.integracion.length} | ${c.tests.e2e.length} |`,
  );
}
md.push('', '## Candidatos a gap', '');
const seccion = (titulo, items, fmt, nota = '') => {
  md.push(`### ${titulo} (${items.length})`, '');
  if (nota) md.push(nota, '');
  if (!items.length) md.push('Ninguno.', '');
  else {
    for (const it of items.slice(0, 80)) md.push(`- ${fmt(it)}`);
    if (items.length > 80) md.push(`- … y ${items.length - 80} más (ver el JSON)`);
    md.push('');
  }
};
seccion(
  'Casos de uso del MVP sin rastro completo en el código',
  gaps.casosSinRastro,
  (c) =>
    `**${c.uc}** ${c.titulo} — ${c.estado}${c.servicios.length ? ` (servicios: ${c.servicios.join(', ')})` : ''}${c.pistas.length ? ` · pistas: ${c.pistas.map((x) => '`' + x + '`').join(', ')}` : ''}`,
  'Puede faltar la funcionalidad o sólo la mención `UC-nn`. Buscar por el verbo del caso de uso antes de concluir.',
);
seccion(
  'Casos fuera del MVP que igual tienen código',
  gaps.fueraDeFaseConCodigo,
  (c) =>
    `**${c.uc}** ${c.titulo} (${c.fase}) — ${[...c.servicios, ...c.pistas].map((x) => '`' + x + '`').join(', ')}`,
  'O se adelantó al roadmap (está bien, pero hay que decirlo y validarlo como cualquier otro), o el roadmap `07` quedó desactualizado.',
);
seccion(
  'Rutas de API de escritura que ninguna pantalla llama',
  gaps.rutasSinLlamador,
  (r) => `\`${r.ruta}\` (${r.metodos.join(', ')}) — \`${r.archivo}\``,
  'Funcionalidad que existe en el servidor y la persona no puede alcanzar. O el botón falta, o la ruta sobra.',
);
seccion(
  'Llamadas a `/api/...` sin ruta que las atienda',
  gaps.llamadasSinRuta,
  (l) => `\`${l.ruta}\` desde \`${l.desde}\``,
  'Un botón que pega a una ruta que no existe: 404 garantizado.',
);
seccion(
  'Rutas de API que no llaman a ningún servicio',
  gaps.rutasSinServicio,
  (r) => `\`${r.ruta}\` — \`${r.archivo}\``,
  'La lógica de negocio debería vivir en un servicio (`10`, 2.1).',
);
seccion(
  'Servicios que nadie consume',
  gaps.serviciosSinConsumidor,
  (s) => `\`${s.archivo}\`${s.ucs.length ? ` (${s.ucs.join(', ')})` : ''}`,
  'Puede ser una tarea programada o un servicio llamado desde otro servicio: verificar con grep.',
);
seccion(
  'Servicios sin test unitario propio',
  gaps.serviciosSinTestUnitario,
  (s) => `\`${s.archivo}\``,
);
seccion(
  'Pantallas que ninguna prueba e2e abre',
  gaps.pantallasSinE2e,
  (p) => `\`${p.ruta}\` — \`${p.archivo}\``,
);
seccion(
  'Marcas de pendiente en el código',
  gaps.pendientesEnCodigo,
  (x) => `\`${x.lugar}\` — ${x.texto}`,
);

writeFileSync(join(salida, 'trazabilidad.md'), md.join('\n') + '\n');

const resumen = {};
for (const c of lista) resumen[c.estado] = (resumen[c.estado] ?? 0) + 1;
console.log(`Trazabilidad escrita en ${salida}/trazabilidad.md`);
console.log('Casos de uso por estado:', resumen);
console.log(
  `Candidatos: ${gaps.casosSinRastro.length} UC sin rastro completo, ${gaps.rutasSinLlamador.length} rutas sin llamador, ${gaps.llamadasSinRuta.length} llamadas sin ruta, ${gaps.serviciosSinConsumidor.length} servicios sin consumidor, ${gaps.pantallasSinE2e.length} pantallas sin e2e, ${gaps.pendientesEnCodigo.length} marcas de pendiente.`,
);
