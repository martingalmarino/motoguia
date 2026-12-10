import { esRutaConcesionarias, rutaConcesionariaIndexable } from '../concesionarias/catalog';

export const NOINDEX_PATH_PREFIXES = ['/buscar/', '/comparador/'] as const;

export function isSitemapPath(pathname: string): boolean {
  if (pathname.includes('404')) return false;
  if (/\.(txt|json|xml)\/?$/.test(pathname)) return false;
  if (NOINDEX_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))) return false;
  if (esRutaConcesionarias(pathname)) return rutaConcesionariaIndexable(pathname);
  return true;
}
