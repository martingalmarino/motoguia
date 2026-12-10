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
  MIN_LOCALES_COMBO,
  MIN_LOCALES_MARCA_INDEX,
  MIN_LOCALES_PROVINCIA_INDEX,
  SIN_DATO,
  comboSePublica,
  fechaCorta,
  marcaSeIndexa,
  partesTelefono,
  provinciaSeIndexa,
  textoServicios,
  tituloLocal,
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
    expect(interno).toEqual([{ text: '03547426698 int 101', tel: '03547426698101' }]);

    const corto = partesTelefono('3492/429482');
    expect(corto).toEqual([{ text: '3492/429482', tel: '3492429482' }]);

    const nombres = partesTelefono('Abel: 1121668537 | Fede: 1121663776');
    expect(nombres.filter((parte) => parte.tel).map((parte) => parte.tel)).toEqual(['1121668537', '1121663776']);
    expect(nombres.map((parte) => parte.text).join('')).toBe('Abel: 1121668537 | Fede: 1121663776');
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
