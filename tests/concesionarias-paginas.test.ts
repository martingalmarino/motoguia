import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  entradasSitemapConcesionarias,
  excluirBajas,
  paginaCombo,
  paginaIndice,
  paginaMarca,
  paginaProvincia,
  paginasConcesionarias,
  slugsCombo,
  slugsMarca,
  slugsProvincia,
} from '../src/lib/concesionarias/catalog';
import {
  ETIQUETA_SIN_LOCALIDAD,
  MIN_LOCALES_COMBO,
  MIN_LOCALES_MARCA_INDEX,
  MIN_LOCALES_PROVINCIA_INDEX,
  SIN_DATO,
  SIN_LOCALIDAD,
  claveLocalidad,
  comboSePublica,
  fechaCorta,
  marcaSeIndexa,
  partesTelefono,
  provinciaSeIndexa,
  textoServicios,
  tituloLocal,
  varianteMasFrecuente,
} from '../src/lib/concesionarias/present';
import { buildSitemapMeta } from '../src/lib/seo/sitemap-meta';
import { isSitemapPath } from '../src/lib/seo/sitemap';

describe('umbrales de publicación', () => {
  it('indexa una provincia desde 5 locales y una marca desde 10', () => {
    expect(provinciaSeIndexa(4)).toBe(false);
    expect(provinciaSeIndexa(MIN_LOCALES_PROVINCIA_INDEX)).toBe(true);
    expect(marcaSeIndexa(9)).toBe(false);
    expect(marcaSeIndexa(MIN_LOCALES_MARCA_INDEX)).toBe(true);
    expect(comboSePublica(2)).toBe(false);
    expect(comboSePublica(MIN_LOCALES_COMBO)).toBe(true);
  });

  it('deja afuera los ids de bajas', () => {
    const registros = [{ id: 'queda' }, { id: 'sale' }];
    expect(excluirBajas(registros, [{ id: 'sale' }]).map((item) => item.id)).toEqual(['queda']);
  });
});

describe('textos públicos', () => {
  it('arma el título cuando no hay nombre', () => {
    expect(tituloLocal(null, 'Corven', 'Adrogué')).toBe('Punto de venta Corven en Adrogué');
    expect(tituloLocal('  ', 'Corven', 'Adrogué')).toBe('Punto de venta Corven en Adrogué');
    expect(tituloLocal(null, 'Corven', null)).toBe(`Punto de venta Corven en ${SIN_DATO}`);
    expect(tituloLocal('MOTOLANDIA', 'Honda', 'Acasusso')).toBe('MOTOLANDIA');
  });

  it('formatea la fecha de verificación', () => {
    expect(fechaCorta('2026-12-10')).toBe('10/12/2026');
  });

  it('nombra los servicios en orden y no inventa uno vacío', () => {
    expect(textoServicios([])).toBe(SIN_DATO);
    expect(textoServicios(['repuestos', 'ventas'])).toBe('Ventas, Repuestos');
  });

  it('separa teléfonos largos y conserva el texto original', () => {
    const doble = partesTelefono('11-40492739 / 11-40492873');
    expect(doble.filter((parte) => parte.tel)).toEqual([
      { text: '11-40492739', tel: '1140492739' },
      { text: '11-40492873', tel: '1140492873' },
    ]);
    expect(doble.map((parte) => parte.text).join('')).toBe('11-40492739 / 11-40492873');

    const interno = partesTelefono('03547426698 int 101');
    expect(interno).toEqual([
      { text: '03547426698', tel: '03547426698' },
      { text: ' int 101', tel: null },
    ]);

    const nombres = partesTelefono('Abel: 1121668537 | Fede: 1121663776');
    expect(nombres.filter((parte) => parte.tel).map((parte) => parte.tel)).toEqual(['1121668537', '1121663776']);
    expect(nombres.map((parte) => parte.text).join('')).toBe('Abel: 1121668537 | Fede: 1121663776');
  });

  it('separa los teléfonos reales y deja sin enlace el que no se puede partir', () => {
    expect(partesTelefono('1145065661 1153287883')).toEqual([
      { text: '1145065661', tel: '1145065661' },
      { text: ' ', tel: null },
      { text: '1153287883', tel: '1153287883' },
    ]);
    expect(partesTelefono('(02227) 422-123 / 421-664')).toEqual([
      { text: '(02227) 422-123', tel: '02227422123' },
      { text: ' / ', tel: null },
      { text: '421-664', tel: '02227421664' },
    ]);
    expect(partesTelefono('11-5365-7145 int 2001')).toEqual([
      { text: '11-5365-7145', tel: '1153657145' },
      { text: ' int 2001', tel: null },
    ]);
  });

  it('completa el código de área o deja el número corto como texto', () => {
    expect(partesTelefono('0230-4373666 / 43846666')).toEqual([
      { text: '0230-4373666', tel: '02304373666' },
      { text: ' / 43846666', tel: null },
    ]);
    expect(partesTelefono('1128393525 - 42246686')).toEqual([
      { text: '1128393525', tel: '1128393525' },
      { text: ' - ', tel: null },
      { text: '42246686', tel: '1142246686' },
    ]);
    expect(partesTelefono('3492/429482')).toEqual([{ text: '3492/429482', tel: '3492429482' }]);
  });

  it('antepone el 11 a un número de 8 dígitos en CABA y Buenos Aires', () => {
    expect(partesTelefono('4483-1775', 'caba')).toEqual([{ text: '4483-1775', tel: '+541144831775' }]);
    expect(partesTelefono('4483-1775', 'buenos-aires')).toEqual([{ text: '4483-1775', tel: '+541144831775' }]);
    expect(partesTelefono('4250-0923 / 4250-4042', 'caba')).toEqual([
      { text: '4250-0923', tel: '+541142500923' },
      { text: ' / ', tel: null },
      { text: '4250-4042', tel: '+541142504042' },
    ]);
    expect(partesTelefono('4250-0923 / 4250-4042', 'buenos-aires')).toEqual([
      { text: '4250-0923', tel: '+541142500923' },
      { text: ' / ', tel: null },
      { text: '4250-4042', tel: '+541142504042' },
    ]);
    expect(partesTelefono('4483-1775', 'cordoba')).toEqual([{ text: '4483-1775', tel: null }]);
  });

  it('normaliza la clave de localidad y elige la variante más frecuente', () => {
    expect(claveLocalidad('Córdoba')).toBe('cordoba');
    expect(claveLocalidad('CORDOBA')).toBe('cordoba');
    expect(claveLocalidad('Cordoba')).toBe('cordoba');
    expect(claveLocalidad(null)).toBe(SIN_LOCALIDAD);
    expect(claveLocalidad('   ')).toBe(SIN_LOCALIDAD);
    expect(varianteMasFrecuente(new Map([['CORDOBA', 4], ['Córdoba', 8], ['Cordoba', 1]]))).toBe('Córdoba');
    expect(varianteMasFrecuente(new Map([['SANTA FE', 5], ['Santa Fe', 5]]))).toBe('Santa Fe');
  });
});

describe('páginas de concesionarias', () => {
  const paginas = paginasConcesionarias();
  const indice = paginaIndice();
  const bajas = new Set(
    (JSON.parse(readFileSync(join(process.cwd(), 'src/data/concesionarias/bajas.json'), 'utf8')) as { id: string }[]).map(
      (baja) => baja.id,
    ),
  );

  it('genera el índice, las provincias con locales, las marcas y los combos de 3 o más', () => {
    expect(paginas[0]?.path).toBe('/concesionarias/');
    expect(slugsProvincia()).not.toContain('marca');
    expect(slugsMarca()).toContain('kawasaki');
    expect(slugsProvincia().length).toBeGreaterThan(0);
    expect(slugsCombo().every((combo) => combo.provincia !== 'marca')).toBe(true);
    expect(paginas.length).toBe(1 + slugsProvincia().length + slugsMarca().length + slugsCombo().length);
  });

  it('no publica un combo con menos de 3 locales', () => {
    expect(paginaCombo('honda', 'catamarca')).toBeNull();
    expect(slugsCombo().some((combo) => combo.marca === 'honda' && combo.provincia === 'catamarca')).toBe(false);
  });

  it('usa títulos, descripciones y H1 distintos', () => {
    const titles = paginas.map((pagina) => pagina.title);
    const descriptions = paginas.map((pagina) => pagina.description);
    const h1 = paginas.map((pagina) => pagina.h1);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
    expect(new Set(h1).size).toBe(h1.length);
    for (const pagina of paginas) {
      expect(pagina.h1).toBe(pagina.title);
      expect(pagina.description.length).toBeGreaterThan(40);
      expect(pagina.path.endsWith('/')).toBe(true);
      expect(pagina.lastmod).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('indexa solo las páginas que superan el mínimo y las deja fuera del sitemap si no', () => {
    for (const slug of slugsProvincia()) {
      const pagina = paginaProvincia(slug);
      expect(pagina).not.toBeNull();
      const cantidad = pagina!.grupos.reduce((total, grupo) => total + grupo.locales.length, 0);
      expect(pagina!.indexable).toBe(provinciaSeIndexa(cantidad));
      expect(isSitemapPath(pagina!.path)).toBe(pagina!.indexable);
    }
    for (const slug of slugsMarca()) {
      const pagina = paginaMarca(slug);
      expect(pagina).not.toBeNull();
      const cantidad = pagina!.grupos.reduce((total, grupo) => total + grupo.locales.length, 0);
      expect(pagina!.indexable).toBe(marcaSeIndexa(cantidad));
      expect(isSitemapPath(pagina!.path)).toBe(pagina!.indexable);
      expect(pagina!.marca.slug).toBe(slug);
    }
    for (const combo of slugsCombo()) {
      const pagina = paginaCombo(combo.marca, combo.provincia);
      expect(pagina?.indexable).toBe(true);
      expect(pagina!.locales.length).toBeGreaterThanOrEqual(MIN_LOCALES_COMBO);
      expect(isSitemapPath(pagina!.path)).toBe(true);
    }
    expect(isSitemapPath('/concesionarias/')).toBe(true);
    expect(isSitemapPath('/concesionarias/marca/')).toBe(false);
    expect(isSitemapPath('/buscar/')).toBe(false);
    expect(isSitemapPath('/motos/')).toBe(true);
  });

  it('no muestra bajas, coordenadas, tipo de fuente ni correo', () => {
    const locales = slugsProvincia().flatMap((slug) => paginaProvincia(slug)?.grupos.flatMap((grupo) => grupo.locales) ?? []);
    expect(locales.length).toBe(indice.provincias.reduce((total, provincia) => total + provincia.cantidad, 0));
    expect(locales.length).toBe(indice.marcas.reduce((total, marca) => total + marca.cantidad, 0));
    for (const local of locales) {
      expect(bajas.has(local.id)).toBe(false);
      expect(local.direccion).not.toMatch(/@|mailto:|whatsapp/i);
      expect(local.horario).not.toMatch(/@|mailto:|whatsapp/i);
      expect(local.titulo).not.toMatch(/@|mailto:|whatsapp/i);
      if (local.web) expect(local.web.startsWith('http')).toBe(true);
    }
    const corven = locales.find((local) => local.id === 'corven-adrogue-1');
    expect(corven?.titulo).toBe('Punto de venta Corven en Adrogué');
    expect(corven?.oficial).toBe(false);
    const honda = locales.find((local) => local.id === 'honda-acasusso-1');
    expect(honda?.titulo).toBe('MOTOLANDIA');
    expect(honda?.oficial).toBe(true);
    expect(honda?.telefono?.[0]?.tel).toBeTruthy();
  });

  it('une localidades que solo cambian en mayúsculas o acentos', () => {
    const cordoba = paginaProvincia('cordoba');
    expect(cordoba).not.toBeNull();
    const opcion = cordoba!.localidades.filter((item) => item.valor === 'cordoba');
    expect(opcion).toEqual([{ valor: 'cordoba', nombre: 'Córdoba', cantidad: 21 }]);
    const caba = paginaProvincia('caba');
    expect(caba!.localidades.find((item) => item.valor === SIN_LOCALIDAD)?.nombre).toBe(ETIQUETA_SIN_LOCALIDAD);
    const sinDato = caba!.grupos.flatMap((grupo) => grupo.locales).find((local) => local.localidadClave === SIN_LOCALIDAD);
    expect(sinDato?.localidad).toBe(SIN_DATO);
    for (const slug of slugsProvincia()) {
      const pagina = paginaProvincia(slug);
      const valores = pagina!.localidades.map((item) => item.valor);
      expect(new Set(valores).size).toBe(valores.length);
      for (const local of pagina!.grupos.flatMap((grupo) => grupo.locales)) {
        if (local.localidad === SIN_DATO) expect(local.localidadClave).toBe(SIN_LOCALIDAD);
        else expect(local.localidadClave).toBe(claveLocalidad(local.localidad));
      }
    }
  });

  it('reconstruye cada teléfono publicado y no mete el interno en el enlace', () => {
    const telefonos = slugsMarca().flatMap((slug) => {
      const filas = JSON.parse(readFileSync(join(process.cwd(), 'src/data/concesionarias', `${slug}.json`), 'utf8')) as {
        telefono: string | null;
        provincia: string;
      }[];
      return filas.flatMap((fila) => (fila.telefono ? [{ telefono: fila.telefono, provincia: fila.provincia }] : []));
    });
    expect(telefonos.length).toBeGreaterThan(800);
    let sinEnlace = 0;
    for (const { telefono, provincia } of telefonos) {
      const partes = partesTelefono(telefono, provincia);
      expect(partes.map((parte) => parte.text).join('')).toBe(telefono);
      for (const parte of partes) {
        if (parte.tel) {
          const visibles = parte.text.replace(/\D/g, '');
          expect(parte.tel.endsWith(visibles)).toBe(true);
          expect(parte.tel.length).toBeGreaterThanOrEqual(10);
          expect(parte.tel.length).toBeLessThanOrEqual(15);
        } else if (/\d/.test(parte.text)) {
          sinEnlace += 1;
        }
      }
      if (/\bint\b/i.test(telefono)) {
        expect(partes.some((parte) => parte.tel?.includes(telefono.replace(/\D/g, '')))).toBe(false);
      }
    }
    expect(sinEnlace).toBe(19);
  });

  it('cita una fuente por marca con la fecha en formato corto', () => {
    expect(indice.fuentes.map((fuente) => fuente.marca)).toContain('Kawasaki');
    for (const fuente of indice.fuentes) {
      expect(fuente.url.startsWith('http')).toBe(true);
      expect(fuente.fecha).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    }
    const santaCruz = paginaProvincia('santa-cruz');
    expect(santaCruz?.fuentes.length).toBeGreaterThan(0);
    expect(santaCruz?.fuentes.length).toBeLessThan(indice.fuentes.length);
  });

  it('enlaza solo combos que existen', () => {
    const honda = paginaMarca('honda');
    expect(honda).not.toBeNull();
    for (const grupo of honda!.grupos) {
      if (grupo.locales.length >= MIN_LOCALES_COMBO) {
        expect(grupo.enlace?.href).toBe(`/concesionarias/marca/honda/${grupo.slug}/`);
      } else {
        expect(grupo.enlace).toBeNull();
      }
    }
  });

  it('enlaza desde la provincia solo a combos publicados', () => {
    const cordoba = paginaProvincia('cordoba');
    expect(cordoba).not.toBeNull();
    expect(cordoba!.combos.map((item) => item.href)).toEqual([
      '/concesionarias/marca/honda/cordoba/',
      '/concesionarias/marca/yamaha/cordoba/',
      '/concesionarias/marca/gilera/cordoba/',
      '/concesionarias/marca/hero/cordoba/',
      '/concesionarias/marca/bajaj/cordoba/',
      '/concesionarias/marca/sunra/cordoba/',
      '/concesionarias/marca/kawasaki/cordoba/',
    ]);
    expect(cordoba!.combos.some((item) => item.href.includes('/corven/'))).toBe(false);
    const santaCruz = paginaProvincia('santa-cruz');
    expect(santaCruz?.combos).toEqual([]);
    for (const slug of slugsProvincia()) {
      const pagina = paginaProvincia(slug);
      for (const combo of pagina!.combos) {
        expect(slugsCombo().some((item) => `/concesionarias/marca/${item.marca}/${item.provincia}/` === combo.href)).toBe(
          true,
        );
      }
    }
  });

  it('enlaza el combo a la provincia, la marca y las otras marcas de esa provincia', () => {
    const pagina = paginaCombo('honda', 'cordoba');
    expect(pagina).not.toBeNull();
    expect(pagina!.relacionadas.map((item) => item.href)).toEqual([
      '/concesionarias/cordoba/',
      '/concesionarias/marca/honda/',
    ]);
    expect(pagina!.otrasMarcas.map((item) => item.href)).toEqual([
      '/concesionarias/marca/yamaha/cordoba/',
      '/concesionarias/marca/gilera/cordoba/',
      '/concesionarias/marca/hero/cordoba/',
      '/concesionarias/marca/bajaj/cordoba/',
      '/concesionarias/marca/sunra/cordoba/',
      '/concesionarias/marca/kawasaki/cordoba/',
    ]);
    expect(pagina!.otrasMarcas.some((item) => item.href.includes('/honda/'))).toBe(false);
    const catamarca = paginaCombo('yamaha', 'catamarca');
    expect(catamarca?.otrasMarcas).toEqual([]);
    expect(catamarca?.relacionadas.map((item) => item.href)).toEqual([
      '/concesionarias/catamarca/',
      '/concesionarias/marca/yamaha/',
    ]);
  });

  it('suma al sitemap solo las páginas indexables, con lastmod', () => {
    const entradas = entradasSitemapConcesionarias();
    const indexables = paginas.filter((pagina) => pagina.indexable).map((pagina) => pagina.path);
    expect(entradas.map((entrada) => entrada.path).sort()).toEqual([...indexables].sort());
    const meta = buildSitemapMeta();
    expect(meta.get('/concesionarias/')?.lastmod).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(meta.has('/motos/')).toBe(true);
    for (const pagina of paginas) {
      expect(meta.has(pagina.path)).toBe(pagina.indexable);
    }
  });
});
