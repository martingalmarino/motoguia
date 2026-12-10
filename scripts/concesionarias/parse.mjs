import { labelFromSlug, mapProvinceName, normProvince, peelProvince, slugify } from './provinces.mjs';
import {
  attr,
  blankToNull,
  cleanHorario,
  cleanPhone,
  cleanText,
  cleanWeb,
  coords,
  decodeHtml,
  serviciosDe,
  stripContactoPrivado,
  stripTags,
  tipoOficial,
} from './html.mjs';

function sinPostal(value) {
  return String(value ?? '')
    .replace(/\(\s*cp[:\s]*\d+\s*\)/gi, ' ')
    .replace(/\bcp[:\s]*\d+\b/gi, ' ')
    .replace(/\b[A-Za-z]\d{4,5}[A-Za-z]{0,3}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function esSegmentoCalle(value) {
  const text = sinPostal(value);
  if (!text) return false;
  if (/^(av\.?|avenida|calle|c\.|ruta|bv\.?|boulevard|bulevar|pasaje|pje\.?|diagonal)\b/i.test(text)) return true;
  if (/^\d+\s+de\s+\p{L}+$/iu.test(text)) return false;
  return /\d/.test(text);
}

function ciudadPegada(value) {
  const match = sinPostal(value).match(/^(?:av\.?|avenida|calle|ruta)\s+(.+?)\s+(\d+)\s+(.+)$/i);
  if (!match) return null;
  const city = match[3].replace(/[.,]+$/g, '').trim();
  if (!city || /\d/.test(city) || /^(piso|dto|depto|oficina|esquina|de)\b/i.test(city)) return null;
  if (mapProvinceName(city) === 'caba') return null;
  return city;
}

function provinciaEnDireccion(direccion) {
  const text = (cleanText(direccion) ?? '').replace(/,?\s*argentina\.?$/i, '').trim();
  const parts = text.split(',').map((part) => part.trim()).filter(Boolean);
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const peeled = peelProvince(sinPostal(parts[index]));
    if (peeled?.slug && !sinPostal(peeled.resto)) return peeled.slug;
  }
  return null;
}

function localidadDesdeDireccion(direccion) {
  let text = cleanText(direccion) ?? '';
  text = text.replace(/,?\s*argentina\.?$/i, '').trim();
  if (!text) return null;
  const porComa = text.split(',').map((part) => part.trim()).filter(Boolean);
  const porPunto = text.match(/^(.*?)\.\s+([^,]+)$/);
  const abreviatura = porPunto && /^(av|avda|avenida|bv|pje|dr|c)$/i.test(porPunto[1].trim());
  const parts = porComa.length > 1 ? porComa : porPunto && !abreviatura ? [porPunto[1], porPunto[2]] : porComa;
  const cities = [];
  const streets = [];
  let provinceLabel = '';
  for (const part of parts) {
    const peeled = peelProvince(sinPostal(part));
    const resto = peeled ? sinPostal(peeled.resto).replace(/[.,]+$/g, '').trim() : '';
    if (peeled?.slug && !resto) {
      provinceLabel = part.replace(/[.,]+$/g, '').trim();
      continue;
    }
    if (peeled?.slug && /^(ciudad( de)?|cdad\.?)$/i.test(resto)) {
      cities.push(part.replace(/[.,]+$/g, '').trim());
      continue;
    }
    if (peeled?.slug && esSegmentoCalle(resto)) {
      const pegada = ciudadPegada(resto);
      if (pegada) cities.push(pegada);
      else if (peeled.slug !== 'caba') {
        const words = part.replace(/[.,]+$/g, '').trim().split(/\s+/);
        for (let count = 1; count <= 4 && count < words.length; count += 1) {
          const suffix = words.slice(-count).join(' ');
          if (mapProvinceName(suffix) === peeled.slug) {
            cities.push(suffix);
            break;
          }
        }
      }
      continue;
    }
    const piece = (resto || sinPostal(part)).replace(/[.,]+$/g, '').trim();
    if (!piece || normProvince(piece) === 'argentina') continue;
    if (/^(piso|dto|depto|departamento|oficina|esquina)\b/i.test(piece)) continue;
    if (/^[A-Z]{3}$/.test(piece)) continue;
    if (esSegmentoCalle(piece)) {
      streets.push(piece);
      continue;
    }
    if (mapProvinceName(piece) === 'caba') continue;
    cities.push(piece);
  }
  if (cities.length) return cities[cities.length - 1];
  for (const street of streets) {
    const pegada = ciudadPegada(street);
    if (pegada) return pegada;
  }
  if (provinceLabel && mapProvinceName(provinceLabel) && mapProvinceName(provinceLabel) !== 'caba') {
    return provinceLabel.replace(/^provincia de\s+/i, '').trim();
  }
  return null;
}

function base(extra) {
  return {
    nombre: null,
    direccion: null,
    localidad: null,
    provincia: null,
    telefono: null,
    web: null,
    horario: null,
    tipo: null,
    tipo_fuente: null,
    servicios: [],
    lat: null,
    lng: null,
    ...extra,
  };
}

function selectOptions(html, selectId) {
  const match = html.match(new RegExp(`<select[^>]*id="${selectId}"[^>]*>([\\s\\S]*?)</select>`, 'i'));
  if (!match) return [];
  return [...match[1].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([^<]*)/gi)].map((item) => ({
    value: decodeHtml(item[1]).trim(),
    label: decodeHtml(item[2]).trim(),
  }));
}

function poiBlocks(html) {
  return [...html.matchAll(/<poi\b([^>]*)>([\s\S]*?)<\/poi>/gi)].map((match) => ({
    attrs: match[1],
    inner: match[2],
  }));
}

function pointOf(attrs) {
  const point = attr(attrs, 'point');
  if (!point) return { lat: null, lng: null };
  const [lat, lng] = point.split(',');
  return coords(lat, lng);
}

/**
 * @param {string} html
 */
export function parseHonda(html) {
  const options = selectOptions(html, 'province');
  const provinceById = new Map();
  for (const option of options) {
    if (!option.value) continue;
    const slug = mapProvinceName(option.label);
    if (slug) provinceById.set(option.value, slug);
  }
  if (provinceById.size < 20) {
    const fallback = [...html.matchAll(/<option[^>]*value="(\d+)"[^>]*>([^<]+)/g)];
    for (const item of fallback) {
      const slug = mapProvinceName(decodeHtml(item[2]));
      if (slug) provinceById.set(item[1], slug);
    }
  }
  const desktop = html.split('dealers-container desktop')[1]?.split('dealers-container mobile')[0] ?? html;
  const cards = desktop.split('class="dealer-card ').slice(1);
  const registros = [];
  const descartados = [];
  const notas = { hos: 0, websInstagram: 0, subtitulos: new Map(), provinciaPorDireccion: [] };
  for (const card of cards) {
    const category = card.match(/data-category="([^"]*)"/)?.[1] ?? '';
    const provinceId = card.match(/province_id="(\d+)"/)?.[1] ?? '';
    const onclick = card.match(/showDealer\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/);
    const titleHtml = card.match(/class="dealer-title">([\s\S]*?)<\/p>/)?.[1] ?? '';
    const detailsHtml = card.match(/class="dealer-details">([\s\S]*?)<\/p>/)?.[1] ?? '';
    const nombre = blankToNull(stripTags(titleHtml.split(/<br\s*\/?>/i)[0]));
    const razon = blankToNull(stripTags(titleHtml.match(/<span[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? ''));
    const clasificacion = blankToNull(
      stripTags(titleHtml)
        .replace(nombre ?? '', '')
        .replace(razon ?? '', '')
        .replace(/\s+/g, ' '),
    );
    const direccion = blankToNull(
      stripTags(detailsHtml.match(/class="address">([\s\S]*?)<\/span>/)?.[1] ?? '').replace(/^direcci[oó]n:\s*/i, ''),
    );
    const telefono = cleanPhone(detailsHtml.match(/Tel[eé]fono:\s*([^<]+)/i)?.[1] ?? '');
    const webCrudo = stripTags(detailsHtml.match(/Web:\s*([\s\S]*?)(?:<br|$)/i)?.[1] ?? '');
    const web = cleanWeb(webCrudo);
    if (/instagram|instragram/i.test(webCrudo)) notas.websInstagram += 1;
    const provinciaIdSlug = provinceById.get(provinceId) ?? null;
    const provinciaDicha = provinciaEnDireccion(direccion);
    const provincia = provinciaDicha ?? provinciaIdSlug;
    const tokens = category.split('/').map((token) => token.trim()).filter(Boolean);
    if (tokens.includes('HOS')) notas.hos += 1;
    const servicios = [];
    if (tokens.includes('Venta')) servicios.push('ventas');
    if (tokens.includes('Postventa') || tokens.includes('Service')) servicios.push('service');
    if (clasificacion === 'Repuestos Oficiales') servicios.push('repuestos');
    if (clasificacion === 'Taller Oficial de Servicio') servicios.push('service');
    const tipo = clasificacion && /\boficial(?:es)?\b/i.test(clasificacion) ? tipoOficial(clasificacion) : { tipo: null, tipo_fuente: clasificacion };
    const key = clasificacion ?? '(sin clasificación)';
    notas.subtitulos.set(key, (notas.subtitulos.get(key) ?? 0) + 1);
    if (!provincia) {
      descartados.push({ marca: 'honda', referencia: nombre ?? direccion ?? 'sin nombre', motivo: `province_id ${provinceId || 'vacío'} sin equivalente en el selector de la página` });
      continue;
    }
    if (provinciaDicha && provinciaIdSlug && provinciaDicha !== provinciaIdSlug) {
      notas.provinciaPorDireccion.push({ nombre, province_id: provinciaIdSlug, direccion: provinciaDicha });
    }
    const { lat, lng } = coords(onclick?.[1], onclick?.[2]);
    registros.push(base({
      nombre,
      direccion,
      localidad: direccion ? localidadDesdeDireccion(direccion) : null,
      provincia,
      telefono,
      web,
      ...tipo,
      servicios: serviciosDe(servicios),
      lat,
      lng,
      _sort: [nombre ?? '', direccion ?? '', provinceId, lat ?? '', lng ?? ''].join('|'),
    }));
  }
  return { registros, descartados, notas };
}

/**
 * @param {unknown[]} rows
 * @param {string} pageHtml
 * @param {Record<string, {id: number|string, nombre: string}[]>} localidades
 */
export function parseYamaha(rows, pageHtml, localidades) {
  const options = selectOptions(pageHtml, 'combo_provincia');
  const provinceById = new Map();
  for (const option of options) {
    if (!option.value) continue;
    const slug = mapProvinceName(option.label);
    if (slug) provinceById.set(Number(option.value), slug);
  }
  const nameByLocality = new Map();
  for (const list of Object.values(localidades ?? {})) {
    for (const item of list ?? []) nameByLocality.set(Number(item.id), item.nombre);
  }
  const registros = [];
  const descartados = [];
  let slugLocalidad = 0;
  let sinLocalidad = 0;
  for (const row of rows) {
    const productos = Array.isArray(row.productos) ? row.productos : [];
    if (!productos.includes('motos')) {
      descartados.push({
        marca: 'yamaha',
        referencia: row.slug || row.nombre || String(row.id),
        motivo: 'el listado no marca el producto motos (repuestos o náutica)',
      });
      continue;
    }
    const provincia = provinceById.get(Number(row.provincia)) ?? null;
    if (!provincia) {
      descartados.push({
        marca: 'yamaha',
        referencia: row.nombre || row.slug,
        motivo: `provincia id ${row.provincia} sin nombre en el selector de la página`,
      });
      continue;
    }
    let localidad = nameByLocality.get(Number(row.localidad)) ?? null;
    if (!localidad) {
      localidad = localidadDesdeSlug(row.nombre, row.slug);
      if (localidad) slugLocalidad += 1;
      else sinLocalidad += 1;
    }
    const atributos = row.atributos && typeof row.atributos === 'object' ? row.atributos : {};
    const categoria = blankToNull(atributos.CATEGORIA_MOTOS);
    const tipo = categoria === 'multimarca'
      ? { tipo: 'multimarca', tipo_fuente: categoria }
      : { tipo: null, tipo_fuente: categoria };
    const serviciosMoto = lista(atributos.SERVICIOS_MOTOS);
    const servicios = ['ventas'];
    if (serviciosMoto.includes('servicio-motos')) servicios.push('service');
    if (productos.includes('repuestos') || row.repuestos === true) servicios.push('repuestos');
    const { lat, lng } = coords(row.lat, row.lng);
    registros.push(base({
      nombre: blankToNull(row.nombreDeFantasia) ?? blankToNull(row.nombre),
      direccion: blankToNull(row.direccion),
      localidad: blankToNull(localidad),
      provincia,
      telefono: cleanPhone(row.telefono),
      web: cleanWeb(row.web),
      horario: cleanHorario(row.horarios),
      ...tipo,
      servicios: serviciosDe(servicios),
      lat,
      lng,
      _sort: [row.nombre ?? '', row.direccion ?? '', String(row.id)].join('|'),
    }));
  }
  return {
    registros,
    descartados,
    notas: { slugLocalidad, sinLocalidad, catalogo: nameByLocality.size },
  };
}

function lista(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'object') return Object.values(value).map(String);
  return [String(value)];
}

function localidadDesdeSlug(nombre, slug) {
  const nameSlug = slugify(nombre ?? '');
  const dealerSlug = String(slug ?? '');
  if (!nameSlug || !dealerSlug.startsWith(`${nameSlug}-`)) return null;
  const rest = dealerSlug.slice(nameSlug.length + 1).replace(/-\d+$/, '');
  if (!rest || /^\d+$/.test(rest)) return null;
  return labelFromSlug(rest);
}

function jsString(value) {
  return value
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'");
}

function splitObjects(blob) {
  const objects = [];
  let depth = 0;
  let start = -1;
  let quote = '';
  for (let i = 0; i < blob.length; i += 1) {
    const char = blob[i];
    if (quote) {
      if (char === '\\') {
        i += 1;
        continue;
      }
      if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0 && start >= 0) objects.push(blob.slice(start, i + 1));
    }
  }
  return objects;
}

function field(object, name) {
  const match = object.match(new RegExp(`${name}\\s*:\\s*("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*')`));
  if (!match) return '';
  return jsString(match[1].slice(1, -1));
}

function numberField(object, name) {
  const match = object.match(new RegExp(`${name}\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`));
  return match ? match[1] : null;
}

export function parseGilera(html) {
  const match = html.match(/var allLocations=(\[[\s\S]*?\]);/);
  if (!match) throw new Error('Gilera: la página no trae el arreglo allLocations');
  const registros = [];
  const descartados = [];
  for (const object of splitObjects(match[1])) {
    const nombre = blankToNull(field(object, 'name'));
    const address = stripContactoPrivado(field(object, 'address'))?.replace(/^direcci[oó]n:\s*/i, '')?.trim() || null;
    const phoneRaw = field(object, 'phone');
    const telefonoEnDireccion = field(object, 'address').match(/tel[eé]fono:\s*([^\n]+)/i)?.[1];
    const telefono = cleanPhone(phoneRaw) ?? cleanPhone(telefonoEnDireccion ?? '');
    const lugar = lugarGilera(address);
    if (!lugar) {
      descartados.push({
        marca: 'gilera',
        referencia: [nombre, address].filter(Boolean).join(' — ') || 'sin nombre',
        motivo: 'la dirección no nombra una provincia de las 24 jurisdicciones',
      });
      continue;
    }
    const { lat, lng } = coords(numberField(object, 'lat'), numberField(object, 'lng'));
    registros.push(base({
      nombre,
      direccion: address,
      localidad: lugar.localidad,
      provincia: lugar.provincia,
      telefono,
      web: cleanWeb(field(object, 'website')),
      horario: cleanHorario(field(object, 'hours')),
      lat,
      lng,
      _sort: [nombre ?? '', address ?? '', numberField(object, 'myid') ?? ''].join('|'),
    }));
  }
  return { registros, descartados, notas: {} };
}

function lugarGilera(address) {
  if (!address) return null;
  const dash = address.split(/\s+[-–—]\s+/).map((part) => part.trim()).filter(Boolean);
  if (dash.length >= 2) {
    for (let index = dash.length - 1; index >= 0; index -= 1) {
      const peeled = peelProvince(sinPostal(dash[index]));
      if (!peeled?.slug) continue;
      let localidad = index > 0 ? dash[index - 1] : '';
      if (localidad.includes(',')) localidad = localidad.split(',').pop() ?? '';
      localidad = sinPostal(localidad).replace(/[.,]+$/g, '').trim();
      if (normProvince(dash[index]).endsWith('corrientes capital') || normProvince(localidad) === 'corrientes capital') {
        localidad = 'Corrientes';
      } else if (!localidad || esSegmentoCalle(localidad)) {
        localidad = peeled.resto && !esSegmentoCalle(peeled.resto) ? peeled.resto : '';
      }
      return { provincia: peeled.slug, localidad: blankToNull(localidad) };
    }
  }
  const comma = address.split(',').map((part) => part.trim()).filter(Boolean);
  for (let index = comma.length - 1; index >= 0; index -= 1) {
    const peeled = peelProvince(sinPostal(comma[index]));
    if (!peeled?.slug) continue;
    const previous = index > 0 ? sinPostal(comma[index - 1]).replace(/[.,]+$/g, '').trim() : '';
    let localidad = '';
    if (normProvince(comma[index]).endsWith('corrientes capital') || normProvince(previous) === 'corrientes capital') {
      localidad = 'Corrientes';
    } else if (previous && !esSegmentoCalle(previous)) {
      localidad = previous;
    } else if (peeled.resto && !esSegmentoCalle(peeled.resto)) {
      localidad = peeled.resto;
    } else {
      localidad = ciudadPegada(previous) ?? '';
    }
    return { provincia: peeled.slug, localidad: blankToNull(localidad) };
  }
  return null;
}

function categoriasHero(html) {
  const match = html.match(/var asl_categories = (\{[\s\S]*?\});/);
  if (!match) throw new Error('Hero: la página no trae asl_categories');
  const data = JSON.parse(match[1]);
  const map = new Map();
  for (const category of Object.values(data)) {
    const name = String(category.name ?? '');
    if (/repuesto/i.test(name)) map.set(String(category.id), 'repuestos');
    else if (/taller|servicio/i.test(name)) map.set(String(category.id), 'service');
    else if (/venta/i.test(name)) map.set(String(category.id), 'ventas');
  }
  return map;
}

export function parseHero(html, stores) {
  const categories = categoriasHero(html);
  const registros = [];
  const descartados = [];
  for (const row of stores) {
    const provincia = mapProvinceName(row.state);
    if (!provincia) {
      descartados.push({
        marca: 'hero',
        referencia: row.title || row.street,
        motivo: `provincia "${row.state}" sin equivalente`,
      });
      continue;
    }
    const ids = String(row.categories ?? '').split(',').map((item) => item.trim()).filter(Boolean);
    const servicios = ids.map((id) => categories.get(id)).filter(Boolean);
    const { lat, lng } = coords(row.lat, row.lng);
    registros.push(base({
      nombre: blankToNull(row.title),
      direccion: blankToNull(row.street),
      localidad: blankToNull(row.city),
      provincia,
      telefono: cleanPhone(row.phone),
      web: cleanWeb(row.website),
      horario: horarioHero(row.open_hours),
      servicios: serviciosDe(servicios),
      lat,
      lng,
      _sort: [row.title ?? '', row.street ?? '', String(row.id)].join('|'),
    }));
  }
  return { registros, descartados, notas: {} };
}

function horarioHero(value) {
  if (!value || value === '0') return null;
  let data = value;
  if (typeof value === 'string') {
    try {
      data = JSON.parse(value);
    } catch {
      return cleanHorario(value);
    }
  }
  if (!data || typeof data !== 'object') return null;
  const labels = { mon: 'Lun', tue: 'Mar', wed: 'Mié', thu: 'Jue', fri: 'Vie', sat: 'Sáb', sun: 'Dom' };
  const parts = [];
  for (const [key, label] of Object.entries(labels)) {
    const day = data[key];
    if (day && day !== '0' && day !== 0) parts.push(`${label} ${day}`);
  }
  return parts.length ? parts.join(', ') : null;
}

function parseMapaEtiquetado(html, marca) {
  const registros = [];
  const descartados = [];
  let titulos = 0;
  for (const poi of poiBlocks(html)) {
    const text = cleanText(poi.inner) ?? '';
    const provincia = mapProvinceName(labeled(text, 'Provincia'));
    const nombreVisible = blankToNull(labeled(text, 'Nombre'));
    const title = blankToNull(attr(poi.attrs, 'title'));
    if (title) titulos += 1;
    if (!provincia) {
      descartados.push({
        marca,
        referencia: nombreVisible || title || labeled(text, 'Dirección') || 'sin referencia',
        motivo: `provincia "${labeled(text, 'Provincia') || 'vacía'}" sin equivalente`,
      });
      continue;
    }
    const localidad = blankToNull(labeled(text, 'Localidad') || labeled(text, 'Partido'));
    if (normProvince(localidad) === 'caba' && provincia === 'buenos-aires') {
      descartados.push({
        marca,
        referencia: nombreVisible || title || localidad,
        motivo: 'la ficha dice provincia Buenos Aires y localidad CABA; no se elige una jurisdicción',
      });
      continue;
    }
    const telefono = telefonoDePoi(poi.inner);
    const { lat, lng } = pointOf(poi.attrs);
    const direccion = blankToNull(labeled(text, 'Dirección'));
    registros.push(base({
      nombre: marca === 'corven' || marca === 'mondial' ? null : nombreVisible ?? title,
      direccion,
      localidad,
      provincia,
      telefono,
      lat,
      lng,
      _sort: [nombreVisible ?? title ?? '', direccion ?? '', localidad ?? ''].join('|'),
    }));
  }
  return { registros, descartados, notas: { titulosDeMapa: titulos } };
}

function labeled(text, label) {
  const pattern = new RegExp(`${label}\\s*:\\s*(.*?)(?=\\s+(?:Nombre|Provincia|Partido|Localidad|Tel[eé]fono|Direcci[oó]n|Sitio web)\\s*:|$)`, 'i');
  const match = text.match(pattern);
  return match ? match[1].trim() : '';
}

function telefonoDePoi(inner) {
  const chunk = inner.match(/Tel(?:&eacute;|é|e)fono:\s*<\/strong>\s*([\s\S]*?)<\/p>/i)?.[1]
    ?? inner.match(/Tel(?:&eacute;|é)fono:\s*<\/strong>([\s\S]*?)(?:<strong>|$)/i)?.[1]
    ?? '';
  const hrefs = [...chunk.matchAll(/href="([^"]+)"/gi)].map((match) => decodeHtml(match[1]));
  if (hrefs.some((href) => /whatsapp|wa\.me|wa\.link/i.test(href))) return null;
  const visible = cleanPhone(chunk);
  if (visible) return visible;
  const tel = hrefs.find((href) => href.startsWith('tel:'));
  return tel ? cleanPhone(tel.slice(4)) : null;
}

export function parseCorven(html) {
  return parseMapaEtiquetado(html, 'corven');
}

export function parseMondial(html) {
  return parseMapaEtiquetado(html, 'mondial');
}

export function parseKawasaki(html) {
  return parseMapaEtiquetado(html, 'kawasaki');
}

export function parseBajaj(html) {
  const registros = [];
  const descartados = [];
  for (const poi of poiBlocks(html)) {
    const text = cleanText(poi.inner) ?? '';
    const title = blankToNull(attr(poi.attrs, 'title'));
    const { lat, lng } = pointOf(poi.attrs);
    if (/provincia\s*:/i.test(text)) {
      const provincia = mapProvinceName(labeled(text, 'Provincia'));
      if (!provincia) {
        descartados.push({ marca: 'bajaj', referencia: title || text.slice(0, 80), motivo: `provincia "${labeled(text, 'Provincia')}" sin equivalente` });
        continue;
      }
      registros.push(base({
        nombre: title,
        direccion: blankToNull(labeled(text, 'Dirección') || labeled(text, 'Direccion')),
        localidad: blankToNull(labeled(text, 'Localidad')),
        provincia,
        telefono: cleanPhone(labeled(text, 'Teléfono') || labeled(text, 'Telefono')),
        web: cleanWeb(labeled(text, 'Sitio web')),
        lat,
        lng,
        _sort: [title ?? '', labeled(text, 'Dirección'), labeled(text, 'Localidad')].join('|'),
      }));
      continue;
    }
    const telSplit = text.split(/\bTEL:\s*/i);
    const direccion = blankToNull(telSplit[0]);
    const provincia = provinciaEnSegmentos(direccion ?? '');
    if (!provincia) {
      descartados.push({ marca: 'bajaj', referencia: title || direccion || 'sin referencia', motivo: 'la dirección geocodificada no trae una provincia como segmento propio' });
      continue;
    }
    registros.push(base({
      nombre: title,
      direccion,
      localidad: localidadGeocodificada(direccion ?? '', title),
      provincia,
      telefono: cleanPhone(telSplit[1] ?? ''),
      lat,
      lng,
      _sort: [title ?? '', direccion ?? ''].join('|'),
    }));
  }
  return { registros, descartados, notas: {} };
}

function provinciaEnSegmentos(address) {
  const parts = address.split(',').map((part) => part.trim()).filter(Boolean);
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const slug = mapProvinceName(sinPostal(parts[index]));
    if (slug) return slug;
  }
  return null;
}

function localidadGeocodificada(address, title) {
  const partido = address.match(/partido de\s+([^,]+)/i)?.[1];
  if (partido) return blankToNull(partido);
  const municipio = address.match(/municipio de\s+([^,]+)/i)?.[1];
  if (municipio) return blankToNull(municipio);
  const suffix = title?.split(/\s+-\s+/).pop();
  if (suffix && address.toLowerCase().includes(suffix.toLowerCase())) return blankToNull(suffix);
  return null;
}

export function parseSunra(html) {
  const start = html.indexOf('dataProvincias');
  const bracket = html.indexOf('[', start);
  if (start < 0 || bracket < 0) throw new Error('Sunra: la página no trae dataProvincias');
  let depth = 0;
  let end = -1;
  for (let i = bracket; i < html.length; i += 1) {
    if (html[i] === '[') depth += 1;
    else if (html[i] === ']') {
      depth -= 1;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  const json = html.slice(bracket, end).replace(/,\s*([\]}])/g, '$1');
  const groups = JSON.parse(json);
  const registros = [];
  const descartados = [];
  for (const group of groups) {
    const provincia = mapProvinceName(group.nombre);
    for (const dealer of group.concesionarias ?? []) {
      if (!provincia) {
        descartados.push({ marca: 'sunra', referencia: dealer.concesionaria, motivo: `grupo "${group.nombre}" sin provincia` });
        continue;
      }
      const direccion = blankToNull(dealer.direccion);
      const { lat, lng } = coords(dealer.lat, dealer.lon);
      registros.push(base({
        nombre: blankToNull(dealer.concesionaria),
        direccion,
        localidad: direccion ? localidadDesdeDireccion(direccion) : null,
        provincia,
        telefono: cleanPhone(dealer.contacto),
        horario: cleanHorario(dealer.horarios),
        lat,
        lng,
        _sort: [dealer.concesionaria ?? '', direccion ?? ''].join('|'),
      }));
    }
  }
  return { registros, descartados, notas: {} };
}

export function assignIds(marca, registros, fuenteUrl, fecha, bajas) {
  const groups = new Map();
  for (const registro of registros) {
    const loc = slugify(registro.localidad || '') || 'sin-localidad';
    const list = groups.get(loc) ?? [];
    list.push(registro);
    groups.set(loc, list);
  }
  const out = [];
  const excluidos = [];
  for (const [loc, list] of groups) {
    list.sort((a, b) => String(a._sort).localeCompare(String(b._sort), 'es'));
    list.forEach((registro, index) => {
      const id = `${marca}-${loc}-${index + 1}`;
      if (bajas.has(id)) {
        excluidos.push({ marca, referencia: id, motivo: 'figura en bajas.json' });
        return;
      }
      out.push({
        id,
        marca,
        nombre: registro.nombre,
        direccion: registro.direccion,
        localidad: registro.localidad,
        provincia: registro.provincia,
        telefono: registro.telefono,
        web: registro.web,
        horario: registro.horario,
        tipo: registro.tipo,
        tipo_fuente: registro.tipo_fuente,
        servicios: registro.servicios,
        lat: registro.lat,
        lng: registro.lng,
        fuente_url: fuenteUrl,
        fecha_verificacion: fecha,
      });
    });
  }
  out.sort((a, b) => a.id.localeCompare(b.id, 'es'));
  return { registros: out, excluidos };
}
