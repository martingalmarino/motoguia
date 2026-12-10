/** Nombres de provincia tal como los publican las marcas, normalizados a los 24 slugs. */

const ALIASES = new Map([
  ['caba', 'caba'],
  ['c a b a', 'caba'],
  ['capital federal', 'caba'],
  ['capital', 'caba'],
  ['ciudad autonoma de buenos aires', 'caba'],
  ['ciudad de buenos aires', 'caba'],
  ['cdad autonoma de buenos aires', 'caba'],
  ['buenos aires', 'buenos-aires'],
  ['provincia de buenos aires', 'buenos-aires'],
  ['pcia de buenos aires', 'buenos-aires'],
  ['pcia de bs as', 'buenos-aires'],
  ['bs as', 'buenos-aires'],
  ['bsas', 'buenos-aires'],
  ['gran buenos aires', 'buenos-aires'],
  ['catamarca', 'catamarca'],
  ['chaco', 'chaco'],
  ['chubut', 'chubut'],
  ['cordoba', 'cordoba'],
  ['corrientes', 'corrientes'],
  ['corrientes capital', 'corrientes'],
  ['entre rios', 'entre-rios'],
  ['formosa', 'formosa'],
  ['jujuy', 'jujuy'],
  ['la pampa', 'la-pampa'],
  ['la rioja', 'la-rioja'],
  ['mendoza', 'mendoza'],
  ['misiones', 'misiones'],
  ['neuquen', 'neuquen'],
  ['rio negro', 'rio-negro'],
  ['salta', 'salta'],
  ['san juan', 'san-juan'],
  ['san luis', 'san-luis'],
  ['santa cruz', 'santa-cruz'],
  ['santa fe', 'santa-fe'],
  ['santiago del estero', 'santiago-del-estero'],
  ['tierra del fuego', 'tierra-del-fuego'],
  ['tucuman', 'tucuman'],
]);

const ALIAS_KEYS = [...ALIASES.keys()].sort((a, b) => b.length - a.length);

export function normProvince(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Devuelve el slug o null si el texto no es una provincia (ni un alias cerrado). */
export function mapProvinceName(value) {
  const key = normProvince(value);
  if (!key) return null;
  if (ALIASES.has(key)) return ALIASES.get(key);
  if (key.startsWith('buenos aires ')) return 'buenos-aires';
  if (key.startsWith('capital federal ')) return 'caba';
  return null;
}

/**
 * Si el texto termina en una provincia, la separa del resto.
 * "Ensenada Provincia de Buenos Aires" → { slug: 'buenos-aires', resto: 'Ensenada' }.
 */
export function peelProvince(value) {
  const original = String(value ?? '').replace(/\s+/g, ' ').trim();
  const key = normProvince(original);
  if (!key) return null;
  for (const alias of ALIAS_KEYS) {
    if (key === alias) return { slug: ALIASES.get(alias), resto: '' };
    if (key.endsWith(` ${alias}`)) {
      const restoKey = key.slice(0, key.length - alias.length).replace(/\bprovincia de\s*$/, '').trim();
      const words = original.split(' ');
      const aliasWords = alias.split(' ').length;
      let resto = words.slice(0, Math.max(0, words.length - aliasWords)).join(' ');
      resto = resto.replace(/\bprovincia de\s*$/i, '').trim();
      if (normProvince(resto) !== restoKey && restoKey) {
        resto = resto.replace(/\bprovincia\s*$/i, '').trim();
      }
      return { slug: ALIASES.get(alias), resto };
    }
  }
  return null;
}

export function slugify(value) {
  const slug = normProvince(value).replace(/ /g, '-').replace(/^-|-$/g, '');
  return slug;
}

const SMALL = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e']);

/** "san-miguel-de-tucuman" → "San Miguel de Tucuman". El slug de Yamaha no trae tildes. */
export function labelFromSlug(slug) {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word, index) => (SMALL.has(word) && index > 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}
