import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { z } from 'astro/zod';
import { formatInteger } from '../format';
import {
  ETIQUETA_SIN_LOCALIDAD,
  SIN_DATO,
  SIN_LOCALIDAD,
  claveLocalidad,
  comboSePublica,
  cuentaLocales,
  fechaCorta,
  marcaSeIndexa,
  partesTelefono,
  provinciaSeIndexa,
  textoPublico,
  textoServicios,
  tituloLocal,
  varianteMasFrecuente,
  type ParteTelefono,
} from './present';
import { limpiarRegistros, normalizarWeb } from './normalizar';

export type Registro = z.infer<(typeof import('./schema'))['registroSchema']>;

export type ProvinciaRef = { slug: string; nombre: string };
export type MarcaRef = {
  slug: string;
  nombre: string;
  fuente_nombre: string;
  fuente_url: string;
  brand_id: string | null;
};
export type BajaRef = { id: string; fecha: string };

export type LocalVista = {
  id: string;
  titulo: string;
  marcaSlug: string;
  marcaNombre: string;
  oficial: boolean;
  direccion: string;
  localidad: string;
  localidadClave: string;
  telefono: ParteTelefono[] | null;
  web: string | null;
  horario: string;
  servicios: string;
};

export type FuenteLinea = {
  marca: string;
  url: string;
  fecha: string;
};

export type PaginaSeo = {
  path: string;
  title: string;
  description: string;
  h1: string;
  lede: string;
  indexable: boolean;
  lastmod: string;
};

export type OpcionFiltro = { valor: string; nombre: string; cantidad: number };

export type GrupoMarca = {
  slug: string;
  titulo: string;
  locales: LocalVista[];
};

export type EnlaceDirectorio = {
  href: string;
  nombre: string;
  cantidad: number;
};

export type PaginaProvincia = PaginaSeo & {
  provincia: ProvinciaRef;
  grupos: GrupoMarca[];
  marcas: OpcionFiltro[];
  localidades: OpcionFiltro[];
  combos: EnlaceDirectorio[];
  fuentes: FuenteLinea[];
};

export type GrupoProvincia = {
  slug: string;
  titulo: string;
  enlace: { href: string; texto: string } | null;
  locales: LocalVista[];
};

export type PaginaMarca = PaginaSeo & {
  marca: MarcaRef;
  grupos: GrupoProvincia[];
  fuentes: FuenteLinea[];
};

export type PaginaCombo = PaginaSeo & {
  marca: MarcaRef;
  provincia: ProvinciaRef;
  locales: LocalVista[];
  relacionadas: EnlaceDirectorio[];
  otrasMarcas: EnlaceDirectorio[];
  fuentes: FuenteLinea[];
};

export type PaginaIndice = PaginaSeo & {
  provincias: { slug: string; nombre: string; cantidad: number; href: string }[];
  marcas: { slug: string; nombre: string; cantidad: number; href: string }[];
  fuentes: FuenteLinea[];
};

const DIR = join(process.cwd(), 'src/data/concesionarias');
const SLUG_RESERVADO = 'marca';
const collator = new Intl.Collator('es-AR', { sensitivity: 'base' });

type LocalCargado = { registro: Registro; marca: MarcaRef };

type Dataset = {
  provincias: ProvinciaRef[];
  marcas: MarcaRef[];
  locales: LocalCargado[];
};

let cache: Dataset | null = null;

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(join(DIR, name), 'utf8')) as T;
}

export function excluirBajas<T extends { id: string }>(registros: readonly T[], bajas: readonly { id: string }[]): T[] {
  const ids = new Set(bajas.map((baja) => baja.id));
  return registros.filter((registro) => !ids.has(registro.id));
}

function dataset(): Dataset {
  if (cache) return cache;
  const provincias = readJson<ProvinciaRef[]>('provincias.json');
  const marcas = readJson<MarcaRef[]>('marcas.json');
  const bajas = readJson<BajaRef[]>('bajas.json');
  const cargados: LocalCargado[] = [];
  for (const marca of marcas) {
    const filas = excluirBajas(readJson<Registro[]>(`${marca.slug}.json`), bajas);
    for (const registro of filas) cargados.push({ registro, marca });
  }
  const limpios = limpiarRegistros(cargados.map((fila) => fila.registro));
  const locales = cargados.map((fila, index) => ({ marca: fila.marca, registro: limpios[index]! }));
  cache = { provincias, marcas, locales };
  return cache;
}

export function pathIndice(): string {
  return '/concesionarias/';
}

export function pathProvincia(slug: string): string {
  return `/concesionarias/${slug}/`;
}

export function pathMarca(slug: string): string {
  return `/concesionarias/marca/${slug}/`;
}

export function pathCombo(marca: string, provincia: string): string {
  return `/concesionarias/marca/${marca}/${provincia}/`;
}

function normalizarPath(pathname: string): string {
  const withSlash = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (withSlash !== '/' && !withSlash.endsWith('/')) return `${withSlash}/`;
  return withSlash;
}

export function esRutaConcesionarias(pathname: string): boolean {
  const path = normalizarPath(pathname);
  return path === '/concesionarias/' || path.startsWith('/concesionarias/');
}

function aVista(registro: Registro, marca: MarcaRef): LocalVista {
  const webLimpia = normalizarWeb(registro.web);
  const web = webLimpia && /^https?:\/\//i.test(webLimpia) ? webLimpia : null;
  return {
    id: registro.id,
    titulo: tituloLocal(registro.nombre, marca.nombre, registro.localidad),
    marcaSlug: marca.slug,
    marcaNombre: marca.nombre,
    oficial: registro.tipo === 'oficial',
    direccion: textoPublico(registro.direccion),
    localidad: textoPublico(registro.localidad),
    localidadClave: claveLocalidad(registro.localidad),
    telefono: registro.telefono ? partesTelefono(registro.telefono, registro.provincia) : null,
    web,
    horario: textoPublico(registro.horario),
    servicios: textoServicios(registro.servicios),
  };
}

function compararLocales(a: LocalVista, b: LocalVista): number {
  const aSin = a.localidadClave === SIN_LOCALIDAD;
  const bSin = b.localidadClave === SIN_LOCALIDAD;
  if (aSin !== bSin) return aSin ? 1 : -1;
  const porLugar = collator.compare(a.localidad, b.localidad);
  if (porLugar !== 0) return porLugar;
  const porTitulo = collator.compare(a.titulo, b.titulo);
  if (porTitulo !== 0) return porTitulo;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function vistas(filas: readonly LocalCargado[]): LocalVista[] {
  return filas.map((fila) => aVista(fila.registro, fila.marca)).sort(compararLocales);
}

function ultimaFecha(filas: readonly LocalCargado[]): string {
  return filas.map((fila) => fila.registro.fecha_verificacion).sort().at(-1) ?? '';
}

function fuentesDe(filas: readonly LocalCargado[]): FuenteLinea[] {
  const { marcas } = dataset();
  return marcas
    .map((marca) => {
      const propias = filas.filter((fila) => fila.marca.slug === marca.slug);
      if (propias.length === 0) return null;
      return {
        marca: marca.nombre,
        url: marca.fuente_url,
        fecha: fechaCorta(ultimaFecha(propias)),
      };
    })
    .filter((linea): linea is FuenteLinea => linea !== null);
}

function contar(filas: readonly LocalCargado[], pred: (fila: LocalCargado) => boolean): number {
  return filas.reduce((total, fila) => total + (pred(fila) ? 1 : 0), 0);
}

export function rutaConcesionariaIndexable(pathname: string): boolean {
  const path = normalizarPath(pathname);
  if (path === '/concesionarias/') return true;
  const combo = /^\/concesionarias\/marca\/([^/]+)\/([^/]+)\/$/.exec(path);
  if (combo) return comboSePublica(contarCombo(combo[1], combo[2]));
  const marca = /^\/concesionarias\/marca\/([^/]+)\/$/.exec(path);
  if (marca) return marcaSeIndexa(contarMarca(marca[1]));
  const provincia = /^\/concesionarias\/([^/]+)\/$/.exec(path);
  if (!provincia || provincia[1] === SLUG_RESERVADO) return false;
  return provinciaSeIndexa(contarProvincia(provincia[1]));
}

function filasProvincia(slug: string): LocalCargado[] {
  return dataset().locales.filter((fila) => fila.registro.provincia === slug);
}

function filasMarca(slug: string): LocalCargado[] {
  return dataset().locales.filter((fila) => fila.registro.marca === slug);
}

function filasCombo(marca: string, provincia: string): LocalCargado[] {
  return dataset().locales.filter((fila) => fila.registro.marca === marca && fila.registro.provincia === provincia);
}

function contarProvincia(slug: string): number {
  return filasProvincia(slug).length;
}

function contarMarca(slug: string): number {
  return filasMarca(slug).length;
}

function contarCombo(marca: string, provincia: string): number {
  return filasCombo(marca, provincia).length;
}

function descripcionProvincia(nombre: string, cantidad: number): string {
  if (cantidad === 1) {
    return `1 local de motos en ${nombre}, con dirección, teléfono y horario del listado oficial.`;
  }
  return `${formatInteger(cantidad)} locales de motos en ${nombre}, agrupados por marca. Dirección, teléfono y horario del listado oficial.`;
}

function ledeProvincia(nombre: string, cantidad: number): string {
  if (cantidad === 1) return `Hay 1 local en ${nombre}.`;
  return `Hay ${formatInteger(cantidad)} locales en ${nombre}. Están agrupados por marca. Podés filtrar por marca y por localidad.`;
}

function descripcionMarca(nombre: string, cantidad: number): string {
  if (cantidad === 1) {
    return `1 local de ${nombre} en Argentina, con dirección, teléfono y horario del listado oficial.`;
  }
  return `${formatInteger(cantidad)} locales de ${nombre} en Argentina, agrupados por provincia. Datos del listado oficial de ${nombre}.`;
}

function descripcionCombo(marca: string, provincia: string, cantidad: number): string {
  if (cantidad === 1) {
    return `1 local de ${marca} en ${provincia}, con dirección, teléfono y horario del listado oficial.`;
  }
  return `${formatInteger(cantidad)} locales de ${marca} en ${provincia}, con dirección, teléfono y horario del listado oficial.`;
}

export function paginaIndice(): PaginaIndice {
  const { provincias, marcas, locales } = dataset();
  const conProvincia = provincias
    .map((provincia) => ({
      slug: provincia.slug,
      nombre: provincia.nombre,
      cantidad: contar(locales, (fila) => fila.registro.provincia === provincia.slug),
      href: pathProvincia(provincia.slug),
    }))
    .filter((provincia) => provincia.cantidad > 0 && provincia.slug !== SLUG_RESERVADO);
  const conMarca = marcas
    .map((marca) => ({
      slug: marca.slug,
      nombre: marca.nombre,
      cantidad: contar(locales, (fila) => fila.registro.marca === marca.slug),
      href: pathMarca(marca.slug),
    }))
    .filter((marca) => marca.cantidad > 0);
  const total = locales.length;
  const title = 'Concesionarias de motos en Argentina';
  return {
    path: pathIndice(),
    title,
    h1: title,
    description: `${formatInteger(total)} locales de motos en Argentina, en ${formatInteger(conProvincia.length)} provincias y ${formatInteger(conMarca.length)} marcas. Dirección y teléfono según el listado oficial de cada marca.`,
    lede: 'Elegí una provincia o una marca para ver los locales con dirección, teléfono y horario. Los datos salen del listado oficial de cada marca.',
    indexable: true,
    lastmod: ultimaFecha(locales),
    provincias: conProvincia,
    marcas: conMarca,
    fuentes: fuentesDe(locales),
  };
}

export function slugsProvincia(): string[] {
  return paginaIndice().provincias.map((provincia) => provincia.slug);
}

export function slugsMarca(): string[] {
  return paginaIndice().marcas.map((marca) => marca.slug);
}

export function slugsCombo(): { marca: string; provincia: string }[] {
  const { provincias, marcas } = dataset();
  const combos: { marca: string; provincia: string }[] = [];
  for (const marca of marcas) {
    for (const provincia of provincias) {
      if (provincia.slug === SLUG_RESERVADO) continue;
      if (comboSePublica(contarCombo(marca.slug, provincia.slug))) {
        combos.push({ marca: marca.slug, provincia: provincia.slug });
      }
    }
  }
  return combos;
}

export function paginaProvincia(slug: string): PaginaProvincia | null {
  if (slug === SLUG_RESERVADO) return null;
  const { provincias, marcas } = dataset();
  const provincia = provincias.find((item) => item.slug === slug);
  if (!provincia) return null;
  const filas = filasProvincia(slug);
  if (filas.length === 0) return null;
  const grupos = marcas
    .map((marca) => {
      const propias = filas.filter((fila) => fila.marca.slug === marca.slug);
      if (propias.length === 0) return null;
      return { slug: marca.slug, titulo: marca.nombre, locales: vistas(propias) };
    })
    .filter((grupo): grupo is GrupoMarca => grupo !== null);
  const localidades = new Map<string, OpcionFiltro & { variantes: Map<string, number> }>();
  for (const grupo of grupos) {
    for (const local of grupo.locales) {
      const actual = localidades.get(local.localidadClave) ?? {
        valor: local.localidadClave,
        nombre: ETIQUETA_SIN_LOCALIDAD,
        cantidad: 0,
        variantes: new Map<string, number>(),
      };
      actual.cantidad += 1;
      if (local.localidadClave !== SIN_LOCALIDAD) {
        actual.variantes.set(local.localidad, (actual.variantes.get(local.localidad) ?? 0) + 1);
      }
      localidades.set(local.localidadClave, actual);
    }
  }
  const opcionesLocalidad = [...localidades.values()].map(({ valor, cantidad, variantes }) => ({
    valor,
    cantidad,
    nombre: valor === SIN_LOCALIDAD ? ETIQUETA_SIN_LOCALIDAD : varianteMasFrecuente(variantes),
  }));
  const title = `Concesionarias de motos en ${provincia.nombre}`;
  return {
    path: pathProvincia(slug),
    title,
    h1: title,
    description: descripcionProvincia(provincia.nombre, filas.length),
    lede: ledeProvincia(provincia.nombre, filas.length),
    indexable: provinciaSeIndexa(filas.length),
    lastmod: ultimaFecha(filas),
    provincia,
    grupos,
    marcas: grupos.map((grupo) => ({ valor: grupo.slug, nombre: grupo.titulo, cantidad: grupo.locales.length })),
    localidades: opcionesLocalidad.sort((a, b) => {
      if (a.valor === SIN_LOCALIDAD) return 1;
      if (b.valor === SIN_LOCALIDAD) return -1;
      return collator.compare(a.nombre, b.nombre);
    }),
    combos: grupos
      .filter((grupo) => comboSePublica(grupo.locales.length))
      .map((grupo) => ({
        href: pathCombo(grupo.slug, slug),
        nombre: grupo.titulo,
        cantidad: grupo.locales.length,
      })),
    fuentes: fuentesDe(filas),
  };
}

export function paginaMarca(slug: string): PaginaMarca | null {
  const { provincias, marcas } = dataset();
  const marca = marcas.find((item) => item.slug === slug);
  if (!marca) return null;
  const filas = filasMarca(slug);
  if (filas.length === 0) return null;
  const grupos = provincias
    .filter((provincia) => provincia.slug !== SLUG_RESERVADO)
    .map((provincia) => {
      const propias = filas.filter((fila) => fila.registro.provincia === provincia.slug);
      if (propias.length === 0) return null;
      const publicada = comboSePublica(propias.length);
      return {
        slug: provincia.slug,
        titulo: provincia.nombre,
        enlace: publicada
          ? {
              href: pathCombo(marca.slug, provincia.slug),
              texto: `Concesionarias ${marca.nombre} en ${provincia.nombre}`,
            }
          : null,
        locales: vistas(propias),
      };
    })
    .filter((grupo): grupo is GrupoProvincia => grupo !== null);
  const title = `Concesionarias ${marca.nombre} en Argentina`;
  return {
    path: pathMarca(slug),
    title,
    h1: title,
    description: descripcionMarca(marca.nombre, filas.length),
    lede:
      filas.length === 1
        ? `Hay 1 local de ${marca.nombre} en el país.`
        : `Hay ${formatInteger(filas.length)} locales de ${marca.nombre} en el país. Están agrupados por provincia.`,
    indexable: marcaSeIndexa(filas.length),
    lastmod: ultimaFecha(filas),
    marca,
    grupos,
    fuentes: fuentesDe(filas),
  };
}

export function paginaCombo(marcaSlug: string, provinciaSlug: string): PaginaCombo | null {
  if (provinciaSlug === SLUG_RESERVADO) return null;
  const { provincias, marcas } = dataset();
  const marca = marcas.find((item) => item.slug === marcaSlug);
  const provincia = provincias.find((item) => item.slug === provinciaSlug);
  if (!marca || !provincia) return null;
  const filas = filasCombo(marcaSlug, provinciaSlug);
  if (!comboSePublica(filas.length)) return null;
  const relacionadas: EnlaceDirectorio[] = [];
  if (filasProvincia(provinciaSlug).length > 0) {
    relacionadas.push({
      href: pathProvincia(provinciaSlug),
      nombre: `Concesionarias en ${provincia.nombre}`,
      cantidad: filasProvincia(provinciaSlug).length,
    });
  }
  if (filasMarca(marcaSlug).length > 0) {
    relacionadas.push({
      href: pathMarca(marcaSlug),
      nombre: `Concesionarias ${marca.nombre} en Argentina`,
      cantidad: filasMarca(marcaSlug).length,
    });
  }
  const otrasMarcas = marcas
    .filter((otra) => otra.slug !== marcaSlug && comboSePublica(contarCombo(otra.slug, provinciaSlug)))
    .map((otra) => ({
      href: pathCombo(otra.slug, provinciaSlug),
      nombre: otra.nombre,
      cantidad: contarCombo(otra.slug, provinciaSlug),
    }));
  const title = `Concesionarias ${marca.nombre} en ${provincia.nombre}`;
  return {
    path: pathCombo(marcaSlug, provinciaSlug),
    title,
    h1: title,
    description: descripcionCombo(marca.nombre, provincia.nombre, filas.length),
    lede: `Hay ${cuentaLocales(filas.length)} de ${marca.nombre} en ${provincia.nombre}.`,
    indexable: true,
    lastmod: ultimaFecha(filas),
    marca,
    provincia,
    locales: vistas(filas),
    relacionadas,
    otrasMarcas,
    fuentes: fuentesDe(filas),
  };
}

export function entradasSitemapConcesionarias(): { path: string; lastmod: string }[] {
  const entradas: { path: string; lastmod: string }[] = [];
  const indice = paginaIndice();
  entradas.push({ path: indice.path, lastmod: indice.lastmod });
  for (const slug of slugsProvincia()) {
    const pagina = paginaProvincia(slug);
    if (pagina?.indexable) entradas.push({ path: pagina.path, lastmod: pagina.lastmod });
  }
  for (const slug of slugsMarca()) {
    const pagina = paginaMarca(slug);
    if (pagina?.indexable) entradas.push({ path: pagina.path, lastmod: pagina.lastmod });
  }
  for (const combo of slugsCombo()) {
    const pagina = paginaCombo(combo.marca, combo.provincia);
    if (pagina) entradas.push({ path: pagina.path, lastmod: pagina.lastmod });
  }
  return entradas;
}

export function paginasConcesionarias(): PaginaSeo[] {
  const paginas: PaginaSeo[] = [paginaIndice()];
  for (const slug of slugsProvincia()) {
    const pagina = paginaProvincia(slug);
    if (pagina) paginas.push(pagina);
  }
  for (const slug of slugsMarca()) {
    const pagina = paginaMarca(slug);
    if (pagina) paginas.push(pagina);
  }
  for (const combo of slugsCombo()) {
    const pagina = paginaCombo(combo.marca, combo.provincia);
    if (pagina) paginas.push(pagina);
  }
  return paginas;
}

export { SIN_DATO };
