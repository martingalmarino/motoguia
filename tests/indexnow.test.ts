import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  KEY_PATTERN,
  SITE_HOST,
  SITE_ORIGIN,
  absoluteUrl,
  blogPostPath,
  buildIndexNowPayload,
  chunk,
  classifyStatus,
  collectUrlsFromChanges,
  fichaPath,
  mapBlogFile,
  mapFichaFile,
  parseSitemapLocs,
  parseUrlList,
  readIndexNowKey,
  submitIndexNowBatches,
} from '../scripts/indexnow.mjs';

const brands = [
  { id: 'honda', slug: 'honda' },
  { id: 'royal-enfield', slug: 'royal-enfield' },
];

describe('clave IndexNow', () => {
  it('está publicada en la raíz con 32 hex y el mismo contenido', () => {
    const { key, keyLocation, file } = readIndexNowKey();
    expect(key).toMatch(KEY_PATTERN);
    expect(file).toBe(`public/${key}.txt`);
    expect(keyLocation).toBe(`${SITE_ORIGIN}/${key}.txt`);
  });

  it('rechaza un archivo cuyo contenido no es exactamente la clave', () => {
    const root = mkdtempSync(join(tmpdir(), 'indexnow-'));
    mkdirSync(join(root, 'public'));
    writeFileSync(join(root, 'public', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.txt'), 'otra-cosa');
    expect(() => readIndexNowKey(root)).toThrow(/exactamente la clave/);
  });
});

describe('mapeo de archivos a URLs', () => {
  it('traduce una nota del blog y una ficha a su URL final', () => {
    expect(mapBlogFile('src/content/blog/honda-wave.md', '---\nstatus: published\ncategory: Precios\n---\n')).toMatchObject({
      path: '/blog/honda-wave/',
      published: true,
      category: 'Precios',
    });
    expect(
      mapFichaFile(
        'src/content/motorcycles/honda-wave-110s.md',
        '---\nid: honda-wave-110s\nbrandId: honda\nstatus: published\n---\n',
        brands,
      ),
    ).toMatchObject({
      path: '/motos/honda/honda-wave-110s/',
      published: true,
    });
    expect(blogPostPath('nota')).toBe('/blog/nota/');
    expect(fichaPath('honda', 'wave')).toBe('/motos/honda/wave/');
    expect(absoluteUrl('/blog/')).toBe(`${SITE_ORIGIN}/blog/`);
  });
});

describe('detección de URLs cambiadas', () => {
  it('mapea una nota real y, si cambian posts, suma home, /blog/ y listados', () => {
    const collected = collectUrlsFromChanges({
      changes: [
        {
          status: 'M',
          path: 'src/content/blog/honda-biz-110-vs-wave-110s-precios-noviembre-2026.md',
          previousPath: null,
        },
      ],
      sha: 'HEAD',
      base: 'HEAD',
      brands: JSON.parse(readFileSync('src/data/brands.json', 'utf8')),
    });
    expect(collected.postsChanged).toBe(true);
    expect(collected.live).toEqual(
      expect.arrayContaining([
        absoluteUrl('/blog/honda-biz-110-vs-wave-110s-precios-noviembre-2026/'),
        absoluteUrl('/'),
        absoluteUrl('/blog/'),
      ]),
    );
  });

  it('mapea una ficha real a /motos/marca/modelo/', () => {
    const collected = collectUrlsFromChanges({
      changes: [{ status: 'M', path: 'src/content/motorcycles/honda-wave-110s.md', previousPath: null }],
      sha: 'HEAD',
      base: 'HEAD',
      brands: JSON.parse(readFileSync('src/data/brands.json', 'utf8')),
    });
    expect(collected.fichasChanged).toBe(true);
    expect(collected.live).toEqual(
      expect.arrayContaining([
        absoluteUrl('/motos/honda/honda-wave-110s/'),
        absoluteUrl('/motos/'),
        absoluteUrl('/marcas/honda/'),
      ]),
    );
  });
});

describe('lista manual y verificación HTTP', () => {
  it('acepta URLs absolutas o rutas y descarta otros hosts', () => {
    expect(parseUrlList('https://www.motoguia.com.ar/blog/\n/motos/\nhttps://example.com/x')).toEqual([
      `${SITE_ORIGIN}/blog/`,
      `${SITE_ORIGIN}/motos/`,
    ]);
  });

  it('envía 200, omite redirects y 404, y sí envía 301/308 de URLs eliminadas', () => {
    expect(classifyStatus(200)).toBe('submit');
    expect(classifyStatus(301)).toBe('skip');
    expect(classifyStatus(308)).toBe('skip');
    expect(classifyStatus(404)).toBe('skip');
    expect(classifyStatus(301, { removed: true })).toBe('submit');
    expect(classifyStatus(308, { removed: true })).toBe('submit');
    expect(classifyStatus(404, { removed: true })).toBe('skip');
  });
});

describe('envío a IndexNow', () => {
  it('arma el JSON con host, key, keyLocation y urlList, en lotes', () => {
    const payload = buildIndexNowPayload({
      key: 'a'.repeat(32),
      keyLocation: `${SITE_ORIGIN}/${'a'.repeat(32)}.txt`,
      urlList: [`${SITE_ORIGIN}/`],
    });
    expect(payload).toEqual({
      host: SITE_HOST,
      key: 'a'.repeat(32),
      keyLocation: `${SITE_ORIGIN}/${'a'.repeat(32)}.txt`,
      urlList: [`${SITE_ORIGIN}/`],
    });
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('registra el código y no lanza si IndexNow no es 2xx', async () => {
    const warnings: string[] = [];
    const logs: string[] = [];
    const results = await submitIndexNowBatches({
      urls: [`${SITE_ORIGIN}/blog/`],
      key: 'a'.repeat(32),
      keyLocation: `${SITE_ORIGIN}/${'a'.repeat(32)}.txt`,
      fetchImpl: async () => new Response('nope', { status: 403 }),
      log: (message: string) => logs.push(message),
      warn: (message: string) => warnings.push(message),
    });
    expect(results[0]?.status).toBe(403);
    expect(logs.some((line) => line.includes('HTTP 403'))).toBe(true);
    expect(warnings.some((line) => line.includes('403'))).toBe(true);
  });

  it('lee las URLs del sitemap', () => {
    expect(parseSitemapLocs('<loc>https://www.motoguia.com.ar/sitemap-0.xml</loc>')).toEqual([
      'https://www.motoguia.com.ar/sitemap-0.xml',
    ]);
  });
});
