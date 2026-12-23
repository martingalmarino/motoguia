function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Coordenada por defecto de la fuente Honda: centro de Buenos Aires. */
export const COORD_DEFECTO_LAT = -34.603722;
export const COORD_DEFECTO_LNG = -58.381592;

const CAPITAL_POR_PROVINCIA: Record<string, string> = {
  caba: 'CABA',
  'buenos-aires': 'La Plata',
  catamarca: 'Catamarca',
  chaco: 'Resistencia',
  chubut: 'Rawson',
  cordoba: 'Córdoba',
  corrientes: 'Corrientes',
  'entre-rios': 'Paraná',
  formosa: 'Formosa',
  jujuy: 'San Salvador de Jujuy',
  'la-pampa': 'Santa Rosa',
  'la-rioja': 'La Rioja',
  mendoza: 'Mendoza',
  misiones: 'Posadas',
  neuquen: 'Neuquén',
  'rio-negro': 'Viedma',
  salta: 'Salta',
  'san-juan': 'San Juan',
  'san-luis': 'San Luis',
  'santa-cruz': 'Río Gallegos',
  'santa-fe': 'Santa Fe',
  'santiago-del-estero': 'Santiago del Estero',
  'tierra-del-fuego': 'Ushuaia',
  tucuman: 'San Miguel de Tucumán',
};

/**
 * Alias explícitos: misma ciudad con otra escritura, recorte o sufijo.
 * No incluye ciudades distintas aunque el nombre se parezca.
 */
const ALIAS_POR_PROVINCIA: Record<string, Record<string, string>> = {
  'buenos-aires': {
    acasusso: 'Acassuso',
  },
  caba: {
    'capital federal': 'CABA',
  },
  catamarca: {
    'san fernando del valle de': 'San Fernando del Valle de Catamarca',
  },
  'santa-fe': {
    'santa fe de la vera cru': 'Santa Fe de la Vera Cruz',
  },
  tucuman: {
    'san miguel de': 'San Miguel de Tucumán',
    'yerba buen': 'Yerba Buena',
  },
};

export type FilaLocalidad = {
  localidad: string | null;
  provincia: string;
};

function claveSimple(nombre: string): string {
  return fold(nombre).replace(/\s+/g, ' ');
}

function capitalDe(provincia: string): string | null {
  return CAPITAL_POR_PROVINCIA[provincia] ?? null;
}

/**
 * Lleva una localidad a un nombre intermedio: alias, «Ciudad de» y sufijo Capital.
 * La grafía final la elige el mapa canónico de cada provincia.
 */
export function aliasLocalidad(nombre: string, provincia: string): string {
  const original = nombre.trim().replace(/\s+/g, ' ');
  if (!original) return original;
  const clave = claveSimple(original);
  const alias = ALIAS_POR_PROVINCIA[provincia]?.[clave];
  if (alias) return alias;

  const capital = capitalDe(provincia);
  if (clave === 'capital' && capital) return capital;
  if (provincia === 'caba' && (clave === 'caba' || clave === 'capital federal')) return 'CABA';

  const sinCiudad = clave.replace(/^ciudad de\s+/, '');
  const sinCapital = sinCiudad.replace(/\s*[-–,]\s*capital$/, '').replace(/\s+capital$/, '');
  if (sinCapital !== clave && capital && sinCapital === claveSimple(capital)) return capital;
  if (sinCapital !== clave && sinCapital) return sinCapital;
  return original;
}

export function claveMapaLocalidad(provincia: string, nombre: string): string {
  return `${provincia}\0${claveSimple(aliasLocalidad(nombre, provincia))}`;
}

/** Elige, por provincia, la grafía más clara de cada ciudad. */
export function mapaCanonicos(filas: readonly FilaLocalidad[]): Map<string, string> {
  const grupos = new Map<string, Map<string, number>>();
  for (const fila of filas) {
    if (fila.localidad == null || fila.localidad.trim() === '') continue;
    const alias = aliasLocalidad(fila.localidad, fila.provincia);
    const key = claveMapaLocalidad(fila.provincia, fila.localidad);
    const conteo = grupos.get(key) ?? new Map<string, number>();
    conteo.set(alias, (conteo.get(alias) ?? 0) + 1);
    grupos.set(key, conteo);
  }
  const canonicos = new Map<string, string>();
  for (const [key, conteo] of grupos) {
    canonicos.set(key, mejorGrafia(conteo));
  }
  return canonicos;
}

/** Prefiere tildes y minúsculas normales; la frecuencia desempata. */
function mejorGrafia(conteo: ReadonlyMap<string, number>): string {
  let mejor = '';
  let mejorPuntaje = -1;
  let mejorCantidad = -1;
  for (const [variante, cantidad] of conteo) {
    const puntaje = puntajeGrafia(variante);
    if (
      puntaje > mejorPuntaje ||
      (puntaje === mejorPuntaje && cantidad > mejorCantidad) ||
      (puntaje === mejorPuntaje && cantidad === mejorCantidad && variante.localeCompare(mejor, 'es') < 0)
    ) {
      mejor = variante;
      mejorPuntaje = puntaje;
      mejorCantidad = cantidad;
    }
  }
  return mejor;
}

function puntajeGrafia(texto: string): number {
  let puntaje = 0;
  if (texto !== texto.toUpperCase()) puntaje += 100;
  puntaje += (texto.match(/[áéíóúñÁÉÍÓÚÑüÜ]/g) ?? []).length * 10;
  if (/\s(?:De|Del|La|Las|Los|Y)\s/.test(texto)) puntaje -= 5;
  return puntaje;
}

export function localidadCanonica(
  nombre: string | null,
  provincia: string,
  canonicos: ReadonlyMap<string, string>,
): string | null {
  if (nombre == null) return null;
  const trimmed = nombre.trim();
  if (!trimmed) return nombre;
  const key = claveMapaLocalidad(provincia, trimmed);
  return canonicos.get(key) ?? aliasLocalidad(trimmed, provincia);
}

/** Saca protocolos repetidos y deja el último http(s) real. */
export function normalizarWeb(web: string | null): string | null {
  if (web == null) return null;
  let actual = web.trim();
  if (!actual) return null;
  const duplicado = /^(https?:\/\/)(https?:\/\/\S+)$/i;
  while (duplicado.test(actual)) {
    actual = actual.replace(duplicado, '$2');
  }
  return actual;
}

export function esCoordPorDefecto(lat: number | null, lng: number | null): boolean {
  return lat === COORD_DEFECTO_LAT && lng === COORD_DEFECTO_LNG;
}

export function coordsConfiables(
  lat: number | null,
  lng: number | null,
): { lat: number | null; lng: number | null } {
  if (lat == null || lng == null) return { lat: null, lng: null };
  if (esCoordPorDefecto(lat, lng)) return { lat: null, lng: null };
  return { lat, lng };
}

export type RegistroLimpieza = FilaLocalidad & {
  web: string | null;
  lat: number | null;
  lng: number | null;
};

export function limpiarRegistro<T extends RegistroLimpieza>(
  registro: T,
  canonicos: ReadonlyMap<string, string>,
): T {
  const coords = coordsConfiables(registro.lat, registro.lng);
  return {
    ...registro,
    localidad: localidadCanonica(registro.localidad, registro.provincia, canonicos),
    web: normalizarWeb(registro.web),
    lat: coords.lat,
    lng: coords.lng,
  };
}

export function limpiarRegistros<T extends RegistroLimpieza>(registros: readonly T[]): T[] {
  const canonicos = mapaCanonicos(registros);
  return registros.map((registro) => limpiarRegistro(registro, canonicos));
}
