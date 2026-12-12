/** Tamaño fijo del archivo estático del blog. La página 1 vive en `/blog/`. */
export const BLOG_PAGE_SIZE = 12;

/** Por debajo de este total, la categoría se publica con `noindex`. */
export const BLOG_CATEGORY_INDEX_MIN = 5;

export const PAGE_ELLIPSIS = '…' as const;

export type PageToken = number | typeof PAGE_ELLIPSIS;

export type CategorySource = {
  category?: string | null;
};

export type BlogCategory = {
  name: string;
  slug: string;
  count: number;
  indexable: boolean;
};

export type PageSlice<T> = {
  items: T[];
  page: number;
  pageCount: number;
  total: number;
  from: number;
  to: number;
};

export const BLOG_HOME_TITLE = 'Blog de Motos';
export const BLOG_HOME_DESCRIPTION =
  'Noticias, análisis y novedades del mercado de motos en Argentina. Lanzamientos, tendencias y datos del sector.';
export const BLOG_HOME_H1 = 'Noticias y análisis del mercado de motos';
export const BLOG_HOME_LEDE = 'Lanzamientos, tendencias y datos del sector en Argentina.';

const BLOG_ROOT = '/blog/';

export function categorySlug(name: string): string {
  return name
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isCategoryIndexable(count: number): boolean {
  return count >= BLOG_CATEGORY_INDEX_MIN;
}

export function pageCountFor(total: number, pageSize = BLOG_PAGE_SIZE): number {
  if (total <= 0) return 1;
  return Math.ceil(total / pageSize);
}

/** Páginas 2, 3, … Nunca incluye la 1: esa URL es la raíz del archivo. */
export function paginatedPageNumbers(total: number, pageSize = BLOG_PAGE_SIZE): number[] {
  const pageCount = pageCountFor(total, pageSize);
  return Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => index + 2);
}

export function paginate<T>(items: readonly T[], page: number, pageSize = BLOG_PAGE_SIZE): PageSlice<T> | null {
  if (!Number.isInteger(page) || page < 1) return null;
  const total = items.length;
  const pageCount = pageCountFor(total, pageSize);
  if (page > pageCount) return null;
  const start = (page - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);
  return {
    items: slice,
    page,
    pageCount,
    total,
    from: slice.length === 0 ? 0 : start + 1,
    to: start + slice.length,
  };
}

/**
 * Ventana compacta. Con 7 páginas o menos muestra todos los números.
 * Con más, muestra la primera, la última y la actual ± 1.
 * Un hueco de una sola página se rellena con ese número, no con elipsis.
 */
export function pageWindow(current: number, total: number): PageToken[] {
  if (!Number.isInteger(total) || total < 1) return [];
  const page = Math.min(Math.max(1, Math.trunc(current)), total);
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);

  const included = new Set<number>([1, total]);
  for (let value = page - 1; value <= page + 1; value += 1) {
    if (value >= 1 && value <= total) included.add(value);
  }

  const sorted = [...included].sort((a, b) => a - b);
  const tokens: PageToken[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const value = sorted[index]!;
    const previous = sorted[index - 1];
    if (previous !== undefined) {
      const gap = value - previous;
      if (gap === 2) tokens.push(previous + 1);
      else if (gap > 2) tokens.push(PAGE_ELLIPSIS);
    }
    tokens.push(value);
  }
  return tokens;
}

export function blogArchivePath(page = 1): string {
  if (page <= 1) return BLOG_ROOT;
  return `${BLOG_ROOT}pagina/${page}/`;
}

export function blogCategoryPath(slug: string, page = 1): string {
  const base = `${BLOG_ROOT}categoria/${slug}/`;
  if (page <= 1) return base;
  return `${base}pagina/${page}/`;
}

export function pagedTitle(title: string, page: number): string {
  if (page <= 1) return title;
  return `${title} — Página ${page}`;
}

export function articulosLabel(count: number): string {
  return count === 1 ? 'artículo' : 'artículos';
}

export function paginationSummary(from: number, to: number, total: number): string {
  return `Mostrando ${from}–${to} de ${total} ${articulosLabel(total)}`;
}

export function categoryLede(count: number, name: string): string {
  return `${count} ${articulosLabel(count)} en ${name}`;
}

export function categoryDescription(count: number, name: string): string {
  return `${categoryLede(count, name)}. Noticias, análisis y novedades del mercado de motos en Argentina.`;
}

export function sameCategory(category: string | null | undefined, slug: string): boolean {
  const label = category?.trim();
  if (!label) return false;
  return categorySlug(label) === slug;
}

export function postsInCategory<T extends CategorySource>(posts: readonly T[], slug: string): T[] {
  return posts.filter((post) => sameCategory(post.category, slug));
}

function preferredLabel(counts: Map<string, number>): string {
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))[0]![0];
}

export function blogCategories(posts: readonly CategorySource[]): BlogCategory[] {
  const groups = new Map<string, { labels: Map<string, number>; count: number }>();
  for (const post of posts) {
    const label = post.category?.trim();
    if (!label) continue;
    const slug = categorySlug(label);
    if (!slug) continue;
    const group = groups.get(slug) ?? { labels: new Map<string, number>(), count: 0 };
    group.count += 1;
    group.labels.set(label, (group.labels.get(label) ?? 0) + 1);
    groups.set(slug, group);
  }

  return [...groups.entries()]
    .map(([slug, group]) => ({
      name: preferredLabel(group.labels),
      slug,
      count: group.count,
      indexable: isCategoryIndexable(group.count),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'));
}

/** `false` saca la URL del sitemap. La página 1 de una categoría no usa `/pagina/1/`. */
export function isCategoryArchiveIndexable(pathname: string, categories: readonly BlogCategory[]): boolean {
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`;
  const match = path.match(/^\/blog\/categoria\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(?:pagina\/([1-9]\d*)\/)?$/);
  if (!match) return false;
  const slug = match[1]!;
  const pageRaw = match[2];
  if (pageRaw === '1') return false;
  const page = pageRaw ? Number(pageRaw) : 1;
  const category = categories.find((item) => item.slug === slug);
  if (!category?.indexable) return false;
  return page <= pageCountFor(category.count);
}

function stripQuotes(value: string): string {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

export function readBlogPostMeta(markdown: string): { published: boolean; category?: string } {
  const frontmatter = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const status = frontmatter.match(/^status:\s*([A-Za-z]+)\s*$/m)?.[1];
  const raw = frontmatter.match(/^category:\s*(.+?)\s*$/m)?.[1];
  const category = raw ? stripQuotes(raw).trim() : '';
  return {
    published: status === 'published',
    ...(category ? { category } : {}),
  };
}
