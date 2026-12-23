import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PROVINCIAS_CERRADAS,
  validateConcesionariaDataset,
  validateConcesionariasDir,
  type DatasetInput,
} from '../src/lib/concesionarias/schema';

const fuente = 'https://motos.honda.com.ar/concesionarios/';

function registro(extra: Record<string, unknown> = {}) {
  return {
    id: 'honda-cordoba-1',
    marca: 'honda',
    nombre: 'Ejemplo Motos',
    direccion: 'Calle 1',
    localidad: 'Córdoba',
    provincia: 'cordoba',
    telefono: '351-000-0000',
    web: null,
    horario: null,
    tipo: null,
    tipo_fuente: null,
    servicios: [] as string[],
    lat: null,
    lng: null,
    fuente_url: fuente,
    fecha_verificacion: '2026-12-10',
    ...extra,
  };
}

function dataset(registros: unknown[], extra: Partial<DatasetInput> = {}): DatasetInput {
  return {
    provincias: PROVINCIAS_CERRADAS.map(([slug, nombre]) => ({ slug, nombre })),
    marcas: [{ slug: 'honda', nombre: 'Honda', fuente_nombre: 'Honda Motos', fuente_url: fuente, brand_id: 'honda' }],
    bajas: [],
    registros: [{ archivo: 'honda.json', registros }],
    brandIds: new Set(['honda']),
    ...extra,
  };
}

function errores(registros: unknown[], extra: Partial<DatasetInput> = {}) {
  return validateConcesionariaDataset(dataset(registros, extra)).join('\n');
}

describe('concesionarias', () => {
  it('acepta un registro completo', () => {
    expect(validateConcesionariaDataset(dataset([registro()]))).toEqual([]);
  });

  it('falla si un campo trae un email', () => {
    expect(errores([registro({ direccion: 'local@ejemplo.com' })])).toMatch(/@/);
  });

  it('falla si un campo trae @', () => {
    expect(errores([registro({ horario: 'escribir a local @ ejemplo' })])).toMatch(/@/);
  });

  it('falla si aparece un campo email', () => {
    expect(errores([registro({ email: 'sin-arroba' })])).toMatch(/email/);
  });

  it('falla si falta fuente_url', () => {
    const row = registro();
    delete (row as { fuente_url?: string }).fuente_url;
    expect(errores([row])).toMatch(/fuente_url/);
  });

  it('falla si falta fecha_verificacion', () => {
    const row = registro();
    delete (row as { fecha_verificacion?: string }).fecha_verificacion;
    expect(errores([row])).toMatch(/fecha_verificacion/);
  });

  it('falla si la fecha es inválida', () => {
    expect(errores([registro({ fecha_verificacion: '10/12/2026' })])).toMatch(/fecha_verificacion invalida/);
    expect(errores([registro({ fecha_verificacion: '2026-13-40' })])).toMatch(/fecha_verificacion invalida/);
    expect(errores([registro({ fecha_verificacion: '2026-02-31' })])).toMatch(/fecha_verificacion invalida/);
  });

  it('falla si la marca no existe', () => {
    expect(errores([registro({ marca: 'no-existe', id: 'no-existe-cordoba-1' })])).toMatch(/marca "no-existe" no existe/);
  });

  it('falla si la provincia no existe', () => {
    expect(errores([registro({ provincia: 'marte' })])).toMatch(/provincia "marte" no existe/);
  });

  it('falla si hay ids repetidos', () => {
    expect(errores([registro(), registro()])).toMatch(/id repetido honda-cordoba-1/);
  });

  it('falla si una provincia usa el slug marca', () => {
    const provincias = [
      ...PROVINCIAS_CERRADAS.map(([slug, nombre]) => ({ slug, nombre })),
      { slug: 'marca', nombre: 'Marca' },
    ];
    expect(errores([registro()], { provincias })).toMatch(/slug reservado marca/);
  });

  it('falla si tipo está fuera de la lista', () => {
    expect(errores([registro({ tipo: 'exclusivo' })])).toMatch(/tipo/);
  });

  it('falla si la web tiene el protocolo repetido', () => {
    expect(errores([registro({ web: 'http://http://www.fullmotos.com' })])).toMatch(/protocolo repetido/);
  });

  it('falla si lat y lng son la coordenada por defecto', () => {
    expect(errores([registro({ lat: -34.603722, lng: -58.381592 })])).toMatch(/coordenada por defecto/);
  });

  it('no guarda nombre para Corven ni Mondial', () => {
    const marcas = [
      { slug: 'corven', nombre: 'Corven', fuente_nombre: 'Corven Motos', fuente_url: 'https://corvenmotos.com.ar/concesionarios/', brand_id: 'corven' },
    ];
    const row = registro({
      id: 'corven-lanus-1',
      marca: 'corven',
      nombre: 'Automoto',
      fuente_url: 'https://corvenmotos.com.ar/concesionarios/',
    });
    expect(
      errores([row], {
        marcas,
        brandIds: new Set(['corven']),
        registros: [{ archivo: 'corven.json', registros: [row] }],
      }),
    ).toMatch(/no publica el nombre/);
  });
});

describe('concesionarias del repo', () => {
  it('pasa la validación', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    expect(validateConcesionariasDir(join(root, 'src/data/concesionarias'), join(root, 'src/data/brands.json'))).toEqual([]);
  });
});
