import { describe, expect, it } from 'vitest';
import {
  BLOG_CATEGORY_INDEX_MIN,
  BLOG_PAGE_SIZE,
  PAGE_ELLIPSIS,
  blogArchivePath,
  blogCategories,
  blogCategoryPath,
  categoryDescription,
  categoryLede,
  categorySlug,
  isCategoryArchiveIndexable,
  isCategoryIndexable,
  pageWindow,
  paginate,
  paginatedPageNumbers,
  paginationSummary,
  pagedTitle,
  postsInCategory,
  readBlogPostMeta,
  type BlogCategory,
} from '../src/lib/content/blog-archive';
import { publishedBlogCategories } from '../src/lib/seo/blog-sitemap';
import { isSitemapPath } from '../src/lib/seo/sitemap';

const category = (name: string, count: number): BlogCategory => ({
  name,
  slug: categorySlug(name),
  count,
  indexable: isCategoryIndexable(count),
});

describe('paginación del blog', () => {
  it('parte de a 12 y no arma la página 1 como /pagina/1/', () => {
    expect(BLOG_PAGE_SIZE).toBe(12);
    const items = Array.from({ length: 25 }, (_, index) => index + 1);

    const first = paginate(items, 1);
    const second = paginate(items, 2);
    const third = paginate(items, 3);

    expect(first).toMatchObject({ items: items.slice(0, 12), page: 1, pageCount: 3, total: 25, from: 1, to: 12 });
    expect(second).toMatchObject({ items: items.slice(12, 24), page: 2, pageCount: 3, total: 25, from: 13, to: 24 });
    expect(third).toMatchObject({ items: [25], page: 3, pageCount: 3, total: 25, from: 25, to: 25 });
    expect(paginate(items, 4)).toBeNull();
    expect(paginate(items, 0)).toBeNull();
    expect(paginate(items, 1.5)).toBeNull();
  });

  it('con 12 notas hay una sola página y con 13 aparece la página 2', () => {
    expect(paginatedPageNumbers(0)).toEqual([]);
    expect(paginatedPageNumbers(12)).toEqual([]);
    expect(paginatedPageNumbers(13)).toEqual([2]);
    expect(paginatedPageNumbers(25)).toEqual([2, 3]);
    expect(paginatedPageNumbers(25)).not.toContain(1);
    expect(paginate(Array.from({ length: 12 }, (_, index) => index), 1)?.pageCount).toBe(1);
    expect(paginate([], 1)).toMatchObject({ items: [], page: 1, pageCount: 1, from: 0, to: 0 });
  });

  it('arma las rutas de la página 1 en la raíz y las siguientes en /pagina/', () => {
    expect(blogArchivePath(1)).toBe('/blog/');
    expect(blogArchivePath()).toBe('/blog/');
    expect(blogArchivePath(2)).toBe('/blog/pagina/2/');
    expect(blogCategoryPath('lanzamiento')).toBe('/blog/categoria/lanzamiento/');
    expect(blogCategoryPath('lanzamiento', 1)).toBe('/blog/categoria/lanzamiento/');
    expect(blogCategoryPath('lanzamiento', 2)).toBe('/blog/categoria/lanzamiento/pagina/2/');
    expect(blogArchivePath(2)).not.toContain('/pagina/1/');
  });

  it('diferencia el título y el resumen de la página', () => {
    expect(pagedTitle('Blog de Motos', 1)).toBe('Blog de Motos');
    expect(pagedTitle('Blog de Motos', 2)).toBe('Blog de Motos — Página 2');
    expect(pagedTitle('Lanzamiento', 2)).toBe('Lanzamiento — Página 2');
    expect(paginationSummary(1, 12, 53)).toBe('Mostrando 1–12 de 53 artículos');
    expect(paginationSummary(49, 53, 53)).toBe('Mostrando 49–53 de 53 artículos');
    expect(paginationSummary(1, 1, 1)).toBe('Mostrando 1–1 de 1 artículo');
  });
});

describe('ventana de páginas', () => {
  it('muestra todos los números cuando hay 7 páginas o menos', () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(7, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageWindow(4, 7)).not.toContain(PAGE_ELLIPSIS);
  });

  it('usa elipsis cuando hay muchas páginas y rellena un hueco de una sola', () => {
    expect(pageWindow(1, 8)).toEqual([1, 2, PAGE_ELLIPSIS, 8]);
    expect(pageWindow(4, 8)).toEqual([1, 2, 3, 4, 5, PAGE_ELLIPSIS, 8]);
    expect(pageWindow(5, 10)).toEqual([1, PAGE_ELLIPSIS, 4, 5, 6, PAGE_ELLIPSIS, 10]);
    expect(pageWindow(10, 10)).toEqual([1, PAGE_ELLIPSIS, 9, 10]);
    expect(pageWindow(10, 20)).toEqual([1, PAGE_ELLIPSIS, 9, 10, 11, PAGE_ELLIPSIS, 20]);
    expect(pageWindow(3, 20)).toEqual([1, 2, 3, 4, PAGE_ELLIPSIS, 20]);
    expect(pageWindow(4, 20)).toEqual([1, 2, 3, 4, 5, PAGE_ELLIPSIS, 20]);
    expect(pageWindow(20, 20)).toEqual([1, PAGE_ELLIPSIS, 19, 20]);
  });
});

describe('categorías del blog', () => {
  it('normaliza el slug: minúsculas, sin tildes y con guiones', () => {
    expect(categorySlug('Lanzamiento')).toBe('lanzamiento');
    expect(categorySlug('Trámites')).toBe('tramites');
    expect(categorySlug('Normativa')).toBe('normativa');
    expect(categorySlug('Mercado')).toBe('mercado');
    expect(categorySlug('Precios')).toBe('precios');
    expect(categorySlug('Guía de compra')).toBe('guia-de-compra');
    expect(categorySlug('Seguridad vial')).toBe('seguridad-vial');
    expect(categorySlug('Financiación')).toBe('financiacion');
    expect(categorySlug('Costos')).toBe('costos');
    expect(categorySlug('  Guía   de   compra  ')).toBe('guia-de-compra');
    expect(categorySlug('Año 2026')).toBe('ano-2026');
  });

  it('ordena por cantidad descendente y, en empate, alfabético', () => {
    const posts = [
      { category: 'Financiación' },
      { category: 'Lanzamiento' },
      { category: 'Costos' },
      { category: 'Mercado' },
      { category: 'Lanzamiento' },
      { category: 'Mercado' },
      { category: 'Lanzamiento' },
      { category: 'Normativa' },
      { category: 'Normativa' },
      { category: undefined },
      { category: '   ' },
    ];

    expect(blogCategories(posts).map((item) => [item.name, item.count, item.slug])).toEqual([
      ['Lanzamiento', 3, 'lanzamiento'],
      ['Mercado', 2, 'mercado'],
      ['Normativa', 2, 'normativa'],
      ['Costos', 1, 'costos'],
      ['Financiación', 1, 'financiacion'],
    ]);
  });

  it('agrupa etiquetas que comparten slug y se queda con la más usada', () => {
    const posts = [
      { id: 'a', category: ' Guía de compra ' },
      { id: 'b', category: 'Guia de compra' },
      { id: 'c', category: 'Guía de compra' },
      { id: 'd', category: 'Mercado' },
    ];

    expect(blogCategories(posts)).toMatchObject([
      { name: 'Guía de compra', slug: 'guia-de-compra', count: 3 },
      { name: 'Mercado', slug: 'mercado', count: 1 },
    ]);
    expect(postsInCategory(posts, 'guia-de-compra').map((post) => post.id)).toEqual(['a', 'b', 'c']);
  });

  it('indexa desde 5 notas y marca noindex por debajo', () => {
    expect(BLOG_CATEGORY_INDEX_MIN).toBe(5);
    expect(isCategoryIndexable(4)).toBe(false);
    expect(isCategoryIndexable(5)).toBe(true);
    expect(isCategoryIndexable(0)).toBe(false);
    expect(isCategoryIndexable(15)).toBe(true);

    const thin = [category('Costos', 4), category('Guía de compra', 3)];
    const thick = [category('Precios', 5), category('Lanzamiento', 15)];

    expect(isCategoryArchiveIndexable('/blog/categoria/costos/', thin)).toBe(false);
    expect(isCategoryArchiveIndexable('/blog/categoria/guia-de-compra/', thin)).toBe(false);
    expect(isCategoryArchiveIndexable('/blog/categoria/precios/', thick)).toBe(true);
    expect(isCategoryArchiveIndexable('/blog/categoria/precios/pagina/2/', thick)).toBe(false);
    expect(isCategoryArchiveIndexable('/blog/categoria/lanzamiento/', thick)).toBe(true);
    expect(isCategoryArchiveIndexable('/blog/categoria/lanzamiento/pagina/2/', thick)).toBe(true);
    expect(isCategoryArchiveIndexable('/blog/categoria/lanzamiento/pagina/1/', thick)).toBe(false);
    expect(isCategoryArchiveIndexable('/blog/categoria/lanzamiento/pagina/3/', thick)).toBe(false);
    expect(categoryLede(15, 'Lanzamiento')).toBe('15 artículos en Lanzamiento');
    expect(categoryLede(1, 'Costos')).toBe('1 artículo en Costos');
    expect(categoryDescription(1, 'Costos')).toBe(
      '1 artículo en Costos. Noticias, análisis y novedades del mercado de motos en Argentina.',
    );
  });

  it('lee la categoría del frontmatter y no la del cuerpo', () => {
    const markdown = `---
title: Hola
status: published
category: "Guía de compra"
---

category: Otra
`;
    expect(readBlogPostMeta(markdown)).toEqual({ published: true, category: 'Guía de compra' });
    expect(readBlogPostMeta('---\nstatus: draft\ncategory: Costos\n---\n')).toEqual({
      published: false,
      category: 'Costos',
    });
    expect(readBlogPostMeta('---\nstatus: published\n---\n')).toEqual({ published: true });
  });
});

describe('sitemap del archivo', () => {
  it('mantiene el archivo paginado y excluye categorías por debajo del umbral', () => {
    expect(isSitemapPath('/blog/')).toBe(true);
    expect(isSitemapPath('/blog/pagina/2/')).toBe(true);
    expect(isSitemapPath('/blog/pagina/5/')).toBe(true);

    const categories = publishedBlogCategories();
    expect(categories.length).toBeGreaterThan(0);
    for (const item of categories) {
      expect(item.slug).toBe(categorySlug(item.name));
      expect(item.indexable).toBe(item.count >= BLOG_CATEGORY_INDEX_MIN);
      expect(isSitemapPath(blogCategoryPath(item.slug))).toBe(item.indexable);
      for (const page of paginatedPageNumbers(item.count)) {
        expect(page).toBeGreaterThanOrEqual(2);
        expect(isSitemapPath(blogCategoryPath(item.slug, page))).toBe(item.indexable);
      }
    }
  });
});
