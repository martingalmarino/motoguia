const NAMED = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  ntilde: 'ñ',
  Ntilde: 'Ñ',
  uuml: 'ü',
  Uuml: 'Ü',
  ordm: 'º',
  ordf: 'ª',
  deg: '°',
  iquest: '¿',
  iexcl: '¡',
  middot: '·',
  shy: '',
};

export function decodeHtml(value) {
  let text = String(value ?? '');
  for (let i = 0; i < 2; i += 1) {
    const next = text
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
      .replace(/&([a-zA-Z]+);/g, (match, name) => (name in NAMED ? NAMED[name] : match));
    if (next === text) break;
    text = next;
  }
  return text;
}

export function stripTags(value) {
  return decodeHtml(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
}

export function cleanText(value) {
  const text = stripTags(value).replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
  return text || null;
}

export function blankToNull(value) {
  if (value == null) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text || null;
}

const FORBIDDEN = /@|instagram|instragram|whatsapp|wa\.me|wa\.link|mailto:/i;

export function cleanPhone(value) {
  const text = cleanText(value);
  if (!text) return null;
  const withoutLabel = text.replace(/^tel(?:efono|éfono)?\s*:\s*/i, '').replace(/^tel\s*:\s*/i, '').trim();
  if (!withoutLabel || FORBIDDEN.test(withoutLabel)) return null;
  if (/sitio web|p[aá]gina web|instagram|facebook/i.test(withoutLabel)) return null;
  const digits = withoutLabel.replace(/\D/g, '');
  if (digits.length < 6) return null;
  return withoutLabel;
}

export function cleanWeb(value) {
  const text = cleanText(value);
  if (!text || /^visitar$/i.test(text)) return null;
  if (text.includes('@') && !/https?:/i.test(text)) return null;
  const found = text.match(/https?:\/\/[^\s|,]+|(?:www\.)?[a-z0-9][a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s|,]*)?/gi) ?? [];
  for (const candidate of found) {
    const trimmed = candidate.replace(/[).,;]+$/g, '');
    if (FORBIDDEN.test(trimmed)) continue;
    const url = /^https?:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      if (FORBIDDEN.test(parsed.hostname) || FORBIDDEN.test(parsed.href)) continue;
      return url;
    } catch {
      continue;
    }
  }
  return null;
}

export function cleanHorario(value) {
  const text = cleanText(value);
  if (!text) return null;
  if (!text.replace(/[:\s./-]/g, '')) return null;
  return text.replace(/\n/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function coord(value) {
  if (value == null || value === '') return null;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isFinite(number) ? number : null;
}

export function coords(lat, lng) {
  const latitude = coord(lat);
  const longitude = coord(lng);
  if (latitude == null || longitude == null) return { lat: null, lng: null };
  if (latitude === 0 && longitude === 0) return { lat: null, lng: null };
  return { lat: latitude, lng: longitude };
}

const SERVICE_ORDER = ['ventas', 'service', 'repuestos'];

export function serviciosDe(list) {
  const present = new Set(list);
  return SERVICE_ORDER.filter((item) => present.has(item));
}

export function tipoOficial(texto) {
  const literal = blankToNull(texto);
  if (!literal) return { tipo: null, tipo_fuente: null };
  if (/\boficial(?:es)?\b/i.test(literal)) return { tipo: 'oficial', tipo_fuente: literal };
  return { tipo: null, tipo_fuente: literal };
}

export function attr(tag, name) {
  const pattern = new RegExp(`${name}\\s*=\\s*(?:'([^']*)'|"([^"]*)")`, 'i');
  const match = tag.match(pattern);
  if (!match) return null;
  return decodeHtml(match[1] ?? match[2]);
}

export function stripContactoPrivado(value) {
  const text = stripTags(value);
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line && !FORBIDDEN.test(line) && !/^whats\s*app\b/i.test(line) && !/^tel[eé]fono\s*:/i.test(line));
  return cleanText(lines.join('\n'));
}
