import { defineHastPlugin } from 'satteri';
import type { Element } from 'hast';

/** Colecciones cuyo Markdown se publica dentro de `.prose`. */
const PROSE_TABLE_DIRS = ['/content/blog/', '/content/guides/', '/content/comparisons/', '/content/accessory-guides/'] as const;

export function shouldWrapProseTables(fileURL: URL | undefined): boolean {
  if (!fileURL) return false;
  const path = decodeURIComponent(fileURL.pathname).replaceAll('\\', '/');
  return PROSE_TABLE_DIRS.some((dir) => path.includes(dir));
}

function classNames(element: Element): string[] {
  const value = element.properties?.className ?? element.properties?.class;
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') return value.split(/\s+/).filter(Boolean);
  return [];
}

/**
 * Envuelve cada tabla de blog, guías, comparativas y accesorios en un contenedor.
 * El marco, el radio y el scroll horizontal viven en el div; la tabla vuelve
 * a ser tabla y puede ocupar el 100% del ancho sin desbordar la página.
 */
export const proseTableScrollPlugin = defineHastPlugin({
  name: 'prose-table-scroll',
  element: {
    filter: ['table'],
    visit(node, ctx) {
      if (!shouldWrapProseTables(ctx.fileURL)) return;
      const parent = ctx.parent(node);
      if (parent?.type === 'element' && classNames(parent).includes('table-scroll')) return;
      ctx.wrapNode(node, {
        type: 'element',
        tagName: 'div',
        properties: { className: ['table-scroll'], tabIndex: 0 },
        children: [],
      });
    },
  },
});
