import { isCategoryArchiveIndexable } from '../content/blog-archive';
import { esRutaConcesionarias, rutaConcesionariaIndexable } from '../concesionarias/catalog';
import { publishedBlogCategories } from './blog-sitemap';

export const NOINDEX_PATH_PREFIXES = ['/buscar/', '/comparador/'] as const;

export function isSitemapPath(pathname: string): boolean {
  if (pathname.includes('404')) return false;
  if (/\.(txt|json|xml)\/?$/.test(pathname)) return false;
  if (NOINDEX_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))) return false;
  if (esRutaConcesionarias(pathname)) return rutaConcesionariaIndexable(pathname);
  if (pathname.startsWith('/blog/categoria/')) return isCategoryArchiveIndexable(pathname, publishedBlogCategories());
  return true;
}
