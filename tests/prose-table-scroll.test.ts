import { pathToFileURL } from 'node:url';
import { markdownToHtml } from 'satteri';
import { describe, expect, it } from 'vitest';
import { proseTableScrollPlugin, shouldWrapProseTables } from '../src/lib/markdown/prose-table-scroll';

const markdown = `| Último número | Mes |
| --- | --- |
| 1 | Noviembre |
| 0 | Octubre |

| Modelo | Precio |
| --- | ---: |
| Navi | $3.434.700 |
`;

function render(filePath: string | undefined) {
  return markdownToHtml(markdown, {
    features: { gfm: true },
    hastPlugins: [proseTableScrollPlugin],
    fileURL: filePath ? pathToFileURL(filePath) : undefined,
  });
}

describe('contenedor de tablas de prosa', () => {
  it('reconoce blog, guías, comparativas y accesorios', () => {
    expect(shouldWrapProseTables(pathToFileURL('/repo/src/content/blog/vtv.md'))).toBe(true);
    expect(shouldWrapProseTables(pathToFileURL('/repo/src/content/guides/moto-110-125-150.md'))).toBe(true);
    expect(shouldWrapProseTables(pathToFileURL('/repo/src/content/comparisons/wave-110s-vs-smash.md'))).toBe(true);
    expect(shouldWrapProseTables(pathToFileURL('/repo/src/content/accessory-guides/casco.md'))).toBe(true);
  });

  it('deja afuera fichas y un archivo sin ruta', () => {
    expect(shouldWrapProseTables(pathToFileURL('/repo/src/content/motorcycles/honda-wave-110s.md'))).toBe(false);
    expect(shouldWrapProseTables(undefined)).toBe(false);
  });

  it('envuelve cada tabla del blog y conserva la alineación', () => {
    const { html } = render('/repo/src/content/blog/vtv.md');
    expect(html.match(/class="table-scroll"/g)).toHaveLength(2);
    expect(html).toMatch(/<div class="table-scroll" tabindex="0"><table>/);
    expect(html).toContain('style="text-align: right"');
    expect(html).not.toMatch(/<table[^>]*class="table-scroll"/);
  });

  it('envuelve las tablas de una guía de accesorios', () => {
    const { html } = render('/repo/src/content/accessory-guides/casco.md');
    expect(html).toMatch(/<div class="table-scroll" tabindex="0"><table>/);
  });

  it('no envuelve las tablas de una ficha', () => {
    const { html } = render('/repo/src/content/motorcycles/honda-wave-110s.md');
    expect(html).not.toContain('table-scroll');
    expect(html).toContain('<table>');
  });
});
