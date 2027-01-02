import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { satteri } from '@astrojs/markdown-satteri';
import { indexingEnabled, siteOrigin } from './src/config/site';
import { proseTableScrollPlugin } from './src/lib/markdown/prose-table-scroll';
import { isSitemapPath } from './src/lib/seo/sitemap';
import { buildSitemapMeta } from './src/lib/seo/sitemap-meta';

const sitemapMeta = buildSitemapMeta();

export default defineConfig({
  site: siteOrigin,
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  markdown: {
    processor: satteri({
      // Reparsea <table> HTML del Markdown a HAST para que el plugin las envuelva.
      features: { rawHtml: true },
      hastPlugins: [proseTableScrollPlugin],
    }),
  },
  integrations: [
    sitemap({
      filter: (page) => indexingEnabled && isSitemapPath(new URL(page).pathname),
      serialize(item) {
        const next: Record<string, unknown> = { ...item };
        delete next.lastmod;
        const meta = sitemapMeta.get(new URL(item.url).pathname);
        if (meta) {
          next.lastmod = meta.lastmod;
          if (meta.images.length) next.img = meta.images.map((path) => ({ url: `${siteOrigin}${path}` }));
        }
        return next as typeof item;
      },
      namespaces: {
        news: false,
        xhtml: false,
        image: true,
        video: false,
      },
    }),
  ],
});
