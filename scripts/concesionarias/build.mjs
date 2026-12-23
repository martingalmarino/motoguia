/**
 * Lee los listados oficiales de concesionarias y escribe src/data/concesionarias/{marca}.json.
 *
 *   npm run concesionarias
 *
 * Respeta robots.txt. Entre pedidos al mismo sitio espera 2 segundos.
 * Sunra declara Crawl-delay: 60 y Visit-time 03:00–12:00 UTC (00:00–09:00 en Argentina):
 * el script no le pide la página fuera de esa ventana.
 *
 * Para volver a normalizar HTML ya guardado fuera del repo:
 *   node scripts/concesionarias/build.mjs --from /ruta/fuera/del/repo
 * Ese directorio tiene que incluir honda.body, yamaha.body, yamaha-page.html,
 * yamaha-localidades.json, gilera.body, hero.body, hero-stores.json, corven.body,
 * mondial.body, bajaj.body, kawasaki.body y sunra.body.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  assignIds,
  parseBajaj,
  parseCorven,
  parseGilera,
  parseHero,
  parseHonda,
  parseKawasaki,
  parseMondial,
  parseSunra,
  parseYamaha,
} from './parse.mjs';
import { limpiarRegistros } from '../../src/lib/concesionarias/normalizar.ts';

const root = process.cwd();
const dataDir = join(root, 'src/data/concesionarias');
const UA = 'MotoGuiaBot/1.0 (+https://www.motoguia.com.ar/; verificacion de listados oficiales)';
const MINIMOS = {
  honda: 100,
  yamaha: 100,
  gilera: 100,
  hero: 80,
  corven: 40,
  mondial: 40,
  bajaj: 20,
  sunra: 20,
  kawasaki: 15,
};

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

function fechaArgentina(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Cordoba',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function parseRobots(text) {
  const groups = [];
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line || !line.includes(':')) continue;
    const index = line.indexOf(':');
    const key = line.slice(0, index).trim().toLowerCase();
    const value = line.slice(index + 1).trim();
    if (key === 'user-agent') {
      if (!current || current.rules) {
        current = { agents: [], disallow: [], allow: [], delay: null, rules: false };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (current) {
      current.rules = true;
      if (key === 'disallow' && value) current.disallow.push(value);
      if (key === 'allow' && value) current.allow.push(value);
      if (key === 'crawl-delay') {
        const seconds = Number(value);
        if (Number.isFinite(seconds)) current.delay = seconds;
      }
    }
  }
  return groups.find((group) => group.agents.includes('*')) ?? { disallow: [], allow: [], delay: null };
}

function ruleMatches(rule, path) {
  if (!rule) return false;
  const anchored = rule.endsWith('$');
  const body = anchored ? rule.slice(0, -1) : rule;
  const pattern = body.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${pattern}${anchored ? '$' : ''}`).test(path);
}

function blockedPath(rules, path) {
  const denied = rules.disallow.find((rule) => ruleMatches(rule, path));
  if (!denied) return null;
  if (rules.allow.some((rule) => ruleMatches(rule, path))) return null;
  return denied;
}

class Pacer {
  constructor() {
    this.last = new Map();
    this.delay = new Map();
  }

  setDelay(host, seconds) {
    const ms = Math.max(2000, seconds * 1000);
    this.delay.set(host, Math.max(this.delay.get(host) ?? 0, ms));
  }

  async wait(host) {
    const min = this.delay.get(host) ?? 2000;
    const elapsed = Date.now() - (this.last.get(host) ?? 0);
    if (this.last.has(host) && elapsed < min) await sleep(min - elapsed);
    this.last.set(host, Date.now());
  }
}

const pacer = new Pacer();

async function request(url, { method = 'GET', body = null } = {}) {
  const target = new URL(url);
  await pacer.wait(target.host);
  const response = await fetch(url, {
    method,
    redirect: 'follow',
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body,
  });
  const text = await response.text();
  if (!response.ok) {
    const error = new Error(`${url} respondió ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return text;
}

async function robotsOf(origin) {
  try {
    const text = await request(`${origin}/robots.txt`);
    return { text, rules: parseRobots(text) };
  } catch (error) {
    if (error.status === 404) return { text: '', rules: { disallow: [], allow: [], delay: null } };
    throw error;
  }
}

function assertAllowed(origin, path, rules) {
  const blocked = blockedPath(rules, path);
  if (blocked) throw new Error(`${origin}${path} está bloqueado por robots.txt (${blocked})`);
}

function sunraWindowOpen(now = new Date()) {
  const hhmm = now.getUTCHours() * 100 + now.getUTCMinutes();
  return hhmm >= 300 && hhmm < 1200;
}

async function loadLive() {
  const origins = [
    'https://motos.honda.com.ar',
    'https://www.yamaha-motor.com.ar',
    'https://gilera.com.ar',
    'https://heromotos.com.ar',
    'https://corvenmotos.com.ar',
    'https://mondial.com.ar',
    'https://bajaj.com.ar',
    'https://sunra.com.ar',
    'https://kawasaki.ar',
  ];
  const robots = new Map();
  for (const origin of origins) {
    const host = new URL(origin).host;
    process.stderr.write(`robots ${host}\n`);
    const result = await robotsOf(origin);
    robots.set(host, result);
    if (result.rules.delay) pacer.setDelay(host, result.rules.delay);
  }

  const get = async (url) => {
    const target = new URL(url);
    const rules = robots.get(target.host)?.rules ?? { disallow: [], allow: [] };
    assertAllowed(target.origin, target.pathname, rules);
    process.stderr.write(`GET ${url}\n`);
    return request(url);
  };

  const honda = await get('https://motos.honda.com.ar/concesionarios/');
  const yamahaPage = await get('https://www.yamaha-motor.com.ar/concesionarios/');
  const yamaha = await get('https://www.yamaha-motor.com.ar/concesionarios/listar');
  const gilera = await get('https://gilera.com.ar/concesionarios/');
  const hero = await get('https://heromotos.com.ar/tiendas-y-talleres/');
  const remote = hero.match(/var ASL_REMOTE = (\{.*?\});/);
  if (!remote) throw new Error('Hero: la página no trae ASL_REMOTE');
  const nonce = JSON.parse(remote[1]).nonce;
  assertAllowed('https://heromotos.com.ar', '/wp-admin/admin-ajax.php', robots.get('heromotos.com.ar').rules);
  process.stderr.write('POST hero admin-ajax\n');
  const heroStores = await request('https://heromotos.com.ar/wp-admin/admin-ajax.php', {
    method: 'POST',
    body: `action=asl_load_stores&nonce=${encodeURIComponent(nonce)}&load_all=1`,
  });
  const corven = await get('https://corvenmotos.com.ar/concesionarios/');
  const mondial = await get('https://mondial.com.ar/concesionarios/');
  const bajaj = await get('https://bajaj.com.ar/concesionarios/');
  const kawasaki = await get('https://kawasaki.ar/concesionarios/');

  const provinceOptions = yamahaPage.match(/<select[^>]*id="combo_provincia"[^>]*>([\s\S]*?)<\/select>/i)?.[1] ?? '';
  const provinceIds = [...provinceOptions.matchAll(/value="(\d+)"/g)].map((match) => match[1]);
  const localidades = {};
  for (const id of provinceIds) {
    process.stderr.write(`POST yamaha localidades ${id}\n`);
    const body = await request('https://www.yamaha-motor.com.ar/concesionarios/localidades', {
      method: 'POST',
      body: `id=${id}`,
    });
    localidades[id] = JSON.parse(body);
  }

  const sunraRules = robots.get('sunra.com.ar');
  if (/Visit-time:\s*0300-1200/.test(sunraRules.text) && !sunraWindowOpen()) {
    throw new Error('Sunra pide Visit-time 03:00–12:00 UTC (00:00–09:00 ART). No se leyó el listado.');
  }
  const sunra = await get('https://sunra.com.ar/concesionarios-arg/');
  return { honda, yamaha, yamahaPage, localidades, gilera, hero, heroStores, corven, mondial, bajaj, kawasaki, sunra };
}

function loadFrom(dir) {
  const target = resolve(dir);
  if (target.startsWith(resolve(root))) throw new Error('--from tiene que apuntar a una carpeta fuera del repo');
  const file = (name) => readFileSync(join(target, name), 'utf8');
  return {
    honda: file('honda.body'),
    yamaha: file('yamaha.body'),
    yamahaPage: file('yamaha-page.html'),
    localidades: JSON.parse(file('yamaha-localidades.json')),
    gilera: file('gilera.body'),
    hero: file('hero.body'),
    heroStores: file('hero-stores.json'),
    corven: file('corven.body'),
    mondial: file('mondial.body'),
    bajaj: file('bajaj.body'),
    kawasaki: file('kawasaki.body'),
    sunra: file('sunra.body'),
  };
}

function assertPublico(text, file) {
  if (text.includes('@')) throw new Error(`${file} contiene @ y no se escribe`);
  if (/instagram|instragram|whatsapp|wa\.me|wa\.link|mailto:/i.test(text)) {
    throw new Error(`${file} contiene un contacto que no se publica`);
  }
  if (/no informado/i.test(text)) throw new Error(`${file} contiene "No informado"`);
}

function cobertura(registros) {
  const fields = ['nombre', 'direccion', 'localidad', 'provincia', 'telefono', 'web', 'horario', 'tipo', 'tipo_fuente', 'lat', 'servicios'];
  return Object.fromEntries(fields.map((field) => [
    field,
    registros.filter((registro) => {
      const value = registro[field];
      return Array.isArray(value) ? value.length > 0 : value != null;
    }).length,
  ]));
}

function redact(value) {
  return String(value ?? '').replace(/[^\s@]+@[^\s@]+/g, '[email]');
}

async function main() {
  const from = process.argv.indexOf('--from');
  const raw = from >= 0 ? loadFrom(process.argv[from + 1]) : await loadLive();
  const fecha = fechaArgentina();
  const marcas = JSON.parse(readFileSync(join(dataDir, 'marcas.json'), 'utf8'));
  const bajas = new Set(JSON.parse(readFileSync(join(dataDir, 'bajas.json'), 'utf8')).map((item) => item.id));
  const fuente = Object.fromEntries(marcas.map((marca) => [marca.slug, marca.fuente_url]));

  const parsed = {
    honda: parseHonda(raw.honda),
    yamaha: parseYamaha(JSON.parse(raw.yamaha), raw.yamahaPage, raw.localidades),
    gilera: parseGilera(raw.gilera),
    hero: parseHero(raw.hero, JSON.parse(raw.heroStores)),
    corven: parseCorven(raw.corven),
    mondial: parseMondial(raw.mondial),
    bajaj: parseBajaj(raw.bajaj),
    sunra: parseSunra(raw.sunra),
    kawasaki: parseKawasaki(raw.kawasaki),
  };

  for (const [marca, result] of Object.entries(parsed)) {
    if (result.registros.length < MINIMOS[marca]) {
      throw new Error(`${marca}: solo ${result.registros.length} registros (mínimo de sanidad ${MINIMOS[marca]}). No se escribe para no publicar un listado truncado.`);
    }
  }

  const escritos = {};
  const textos = [];
  const descartados = [];
  const pendientes = [];
  for (const marca of marcas) {
    const result = parsed[marca.slug];
    const { registros, excluidos } = assignIds(marca.slug, result.registros, fuente[marca.slug], fecha, bajas);
    pendientes.push({ slug: marca.slug, registros });
    descartados.push(...result.descartados, ...excluidos);
  }
  const limpios = limpiarRegistros(pendientes.flatMap((item) => item.registros));
  let cursor = 0;
  for (const item of pendientes) {
    const registros = limpios.slice(cursor, cursor + item.registros.length);
    cursor += item.registros.length;
    const text = `${JSON.stringify(registros, null, 2)}\n`;
    assertPublico(text, `${item.slug}.json`);
    escritos[item.slug] = registros;
    textos.push([`${item.slug}.json`, text]);
  }
  for (const [name, text] of textos) writeFileSync(join(dataDir, name), text);

  const porMarca = Object.fromEntries(Object.entries(escritos).map(([marca, registros]) => [marca, registros.length]));
  const porProvincia = {};
  for (const registros of Object.values(escritos)) {
    for (const registro of registros) porProvincia[registro.provincia] = (porProvincia[registro.provincia] ?? 0) + 1;
  }
  const campos = Object.fromEntries(Object.entries(escritos).map(([marca, registros]) => [marca, cobertura(registros)]));
  const motivos = {};
  for (const item of descartados) {
    const key = `${item.marca}: ${item.motivo}`;
    motivos[key] = (motivos[key] ?? 0) + 1;
  }
  const sueltos = descartados.filter((item) => !item.motivo.includes('producto motos'));
  const reporte = {
    fecha,
    porMarca,
    total: Object.values(porMarca).reduce((sum, count) => sum + count, 0),
    porProvincia,
    campos,
    motivos,
    descartados: sueltos.map((item) => ({ marca: item.marca, referencia: redact(item.referencia), motivo: item.motivo })),
    notas: {
      yamahaLocalidadPorSlug: parsed.yamaha.notas.slugLocalidad,
      yamahaSinLocalidad: parsed.yamaha.notas.sinLocalidad,
      hondaHos: parsed.honda.notas.hos,
      hondaSubtitulos: Object.fromEntries(parsed.honda.notas.subtitulos),
      hondaProvinciaPorDireccion: parsed.honda.notas.provinciaPorDireccion,
      corvenTitulosDeMapa: parsed.corven.notas.titulosDeMapa,
      mondialTitulosDeMapa: parsed.mondial.notas.titulosDeMapa,
    },
  };
  console.log(JSON.stringify(reporte, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
