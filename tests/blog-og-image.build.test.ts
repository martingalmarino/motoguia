import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { distUrlToFilePath, readRasterImageMeta } from '../src/lib/seo/image-meta';

const distBlog = join(process.cwd(), 'dist/blog');

function listPostHtml(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const index = join(dir, entry.name, 'index.html');
    if (existsSync(index)) out.push(index);
  }
  return out;
}

function metaContent(html: string, attr: string, property: string): string | null {
  const pattern = new RegExp(
    `<meta[^>]+${attr}=["']${property}["'][^>]+content=["']([^"']+)["'][^>]*>|<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${property}["'][^>]*>`,
    'i',
  );
  const match = html.match(pattern);
  return match?.[1] ?? match?.[2] ?? null;
}

const posts = listPostHtml(distBlog);
const hasDist = posts.length > 0;

describe.skipIf(!hasDist)('og:image de posts en el build', () => {
  it('encuentra el HTML generado de los posts', () => {
    expect(posts.length).toBeGreaterThan(10);
  });

  it('en cada post, type/width/height coinciden con el archivo real de og:image', () => {
    for (const file of posts) {
      const html = readFileSync(file, 'utf8');
      const imageUrl = metaContent(html, 'property', 'og:image');
      const type = metaContent(html, 'property', 'og:image:type');
      const width = metaContent(html, 'property', 'og:image:width');
      const height = metaContent(html, 'property', 'og:image:height');
      const twitterImage = metaContent(html, 'name', 'twitter:image');

      expect(imageUrl, file).toBeTruthy();
      expect(type, file).toBeTruthy();
      expect(width, file).toBeTruthy();
      expect(height, file).toBeTruthy();
      expect(twitterImage, file).toBe(imageUrl);

      const imagePath = distUrlToFilePath(imageUrl!);
      expect(existsSync(imagePath), `${file} → ${imagePath}`).toBe(true);

      const meta = readRasterImageMeta(imagePath);
      expect(type, file).toBe(meta.type);
      expect(Number(width), file).toBe(meta.width);
      expect(Number(height), file).toBe(meta.height);
    }
  });
});
