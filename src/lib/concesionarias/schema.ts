import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'astro/zod';

export const PROVINCIAS_CERRADAS = [
  ['caba', 'Ciudad Autónoma de Buenos Aires'],
  ['buenos-aires', 'Buenos Aires'],
  ['catamarca', 'Catamarca'],
  ['chaco', 'Chaco'],
  ['chubut', 'Chubut'],
  ['cordoba', 'Córdoba'],
  ['corrientes', 'Corrientes'],
  ['entre-rios', 'Entre Ríos'],
  ['formosa', 'Formosa'],
  ['jujuy', 'Jujuy'],
  ['la-pampa', 'La Pampa'],
  ['la-rioja', 'La Rioja'],
  ['mendoza', 'Mendoza'],
  ['misiones', 'Misiones'],
  ['neuquen', 'Neuquén'],
  ['rio-negro', 'Río Negro'],
  ['salta', 'Salta'],
  ['san-juan', 'San Juan'],
  ['san-luis', 'San Luis'],
  ['santa-cruz', 'Santa Cruz'],
  ['santa-fe', 'Santa Fe'],
  ['santiago-del-estero', 'Santiago del Estero'],
  ['tierra-del-fuego', 'Tierra del Fuego'],
  ['tucuman', 'Tucumán'],
] as const;

const SLUGS = new Set<string>(PROVINCIAS_CERRADAS.map(([slug]) => slug));

export function fechaValida(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const provinciaSchema = z
  .object({
    slug: z.string(),
    nombre: z.string().min(1),
  })
  .strict();

const marcaSchema = z
  .object({
    slug: z.string().min(1),
    nombre: z.string().min(1),
    fuente_nombre: z.string().min(1),
    fuente_url: z.string().url(),
    brand_id: z.string().min(1).nullable(),
  })
  .strict();

const bajaSchema = z
  .object({
    id: z.string().min(1),
    fecha: z.string().refine(fechaValida, 'fecha invalida'),
  })
  .strict();

export const registroSchema = z
  .object({
    id: z.string().min(1),
    marca: z.string().min(1),
    nombre: z.string().min(1).nullable(),
    direccion: z.string().min(1).nullable(),
    localidad: z.string().min(1).nullable(),
    provincia: z.string().min(1),
    telefono: z.string().min(1).nullable(),
    web: z
      .string()
      .url()
      .refine((value) => /^https?:\/\//i.test(value), 'web debe ser http(s)')
      .refine((value) => !/^https?:\/\/https?:\/\//i.test(value), 'web tiene el protocolo repetido')
      .nullable(),
    horario: z.string().min(1).nullable(),
    tipo: z.enum(['oficial', 'multimarca']).nullable(),
    tipo_fuente: z.string().min(1).nullable(),
    servicios: z.array(z.enum(['ventas', 'service', 'repuestos'])),
    lat: z.number().finite().nullable(),
    lng: z.number().finite().nullable(),
    fuente_url: z.string().url(),
    fecha_verificacion: z.string().refine(fechaValida, 'fecha_verificacion invalida'),
  })
  .strict();

const PRIVADO = /@|instagram|instragram|whatsapp|wa\.me|wa\.link|mailto:/i;

export interface DatasetInput {
  provincias: unknown;
  marcas: unknown;
  bajas: unknown;
  registros: { archivo: string; registros: unknown }[];
  brandIds: ReadonlySet<string>;
}

function zodErrors(prefix: string, error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join('.') || '(raíz)';
    return `${prefix}: ${path}: ${issue.message}`;
  });
}

function stringsOf(value: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const item of Object.values(value)) {
    if (typeof item === 'string') out.push(item);
    else if (Array.isArray(item)) {
      for (const entry of item) if (typeof entry === 'string') out.push(entry);
    }
  }
  return out;
}

export function validateConcesionariaDataset(input: DatasetInput): string[] {
  const errors: string[] = [];
  const provinciasParsed = z.array(provinciaSchema).safeParse(input.provincias);
  if (!provinciasParsed.success) {
    errors.push(...zodErrors('provincias.json', provinciasParsed.error));
  } else {
    const slugs = provinciasParsed.data.map((item) => item.slug);
    if (slugs.includes('marca')) errors.push('provincias.json: una provincia usa el slug reservado marca');
    const expected = PROVINCIAS_CERRADAS.map(([slug, nombre]) => ({ slug, nombre }));
    if (JSON.stringify(provinciasParsed.data) !== JSON.stringify(expected)) {
      errors.push('provincias.json: la lista tiene que ser exactamente las 24 jurisdicciones');
    }
  }

  const marcasParsed = z.array(marcaSchema).safeParse(input.marcas);
  const marcas = new Map<string, z.infer<typeof marcaSchema>>();
  if (!marcasParsed.success) {
    errors.push(...zodErrors('marcas.json', marcasParsed.error));
  } else {
    for (const marca of marcasParsed.data) {
      if (marcas.has(marca.slug)) errors.push(`marcas.json: slug repetido ${marca.slug}`);
      marcas.set(marca.slug, marca);
      if (marca.brand_id && !input.brandIds.has(marca.brand_id)) {
        errors.push(`marcas.json: ${marca.slug} tiene brand_id "${marca.brand_id}" que no está en brands.json`);
      }
    }
  }

  const bajasParsed = z.array(bajaSchema).safeParse(input.bajas);
  const bajas = new Set<string>();
  if (!bajasParsed.success) errors.push(...zodErrors('bajas.json', bajasParsed.error));
  else for (const baja of bajasParsed.data) bajas.add(baja.id);

  const ids = new Map<string, string>();
  const archivos = new Set<string>();
  for (const file of input.registros) {
    archivos.add(file.archivo);
    if (!Array.isArray(file.registros)) {
      errors.push(`${file.archivo}: tiene que ser un array`);
      continue;
    }
    file.registros.forEach((registro, index) => {
      const parsed = registroSchema.safeParse(registro);
      const where = `${file.archivo}[${index}]`;
      if (!parsed.success) {
        errors.push(...zodErrors(where, parsed.error));
        return;
      }
      const row = parsed.data;
      if (row.marca !== file.archivo.replace(/\.json$/, '')) {
        errors.push(`${where}: marca "${row.marca}" no coincide con el archivo`);
      }
      if (!marcas.has(row.marca)) errors.push(`${where}: marca "${row.marca}" no existe`);
      if (!SLUGS.has(row.provincia)) errors.push(`${where}: provincia "${row.provincia}" no existe`);
      if ((row.marca === 'corven' || row.marca === 'mondial') && row.nombre !== null) {
        errors.push(`${where}: ${row.marca} no publica el nombre del local`);
      }
      if (row.fuente_url !== marcas.get(row.marca)?.fuente_url) {
        errors.push(`${where}: fuente_url no es el listado de la marca`);
      }
      if ((row.lat == null) !== (row.lng == null)) errors.push(`${where}: lat y lng van juntos`);
      if (row.lat === -34.603722 && row.lng === -58.381592) {
        errors.push(`${where}: lat y lng son la coordenada por defecto y no se pueden usar`);
      }
      for (const text of stringsOf(row)) {
        if (text.includes('@')) errors.push(`${where}: contiene @`);
        else if (PRIVADO.test(text)) errors.push(`${where}: contiene un contacto que no se publica`);
        if (/no informado/i.test(text)) errors.push(`${where}: contiene "No informado"`);
      }
      const previous = ids.get(row.id);
      if (previous) errors.push(`${where}: id repetido ${row.id} (también en ${previous})`);
      else ids.set(row.id, where);
      if (bajas.has(row.id)) errors.push(`${where}: id ${row.id} está en bajas.json y tiene que quedar afuera`);
    });
  }

  for (const slug of marcas.keys()) {
    if (!archivos.has(`${slug}.json`)) errors.push(`falta ${slug}.json`);
  }
  return errors;
}

export function validateConcesionariasDir(dir: string, brandsPath: string): string[] {
  const missing: string[] = [];
  const read = (name: string): unknown => {
    try {
      return JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown;
    } catch (error) {
      missing.push(`${name}: no se pudo leer (${error instanceof Error ? error.message : 'error'})`);
      return null;
    }
  };
  const brands = JSON.parse(readFileSync(brandsPath, 'utf8')) as { id: string }[];
  const marcas = read('marcas.json');
  const registros = Array.isArray(marcas)
    ? marcas.map((marca: { slug: string }) => ({ archivo: `${marca.slug}.json`, registros: read(`${marca.slug}.json`) }))
    : [];
  return [
    ...missing,
    ...validateConcesionariaDataset({
      provincias: read('provincias.json'),
      marcas,
      bajas: read('bajas.json'),
      registros,
      brandIds: new Set(brands.map((brand) => brand.id)),
    }),
  ];
}
