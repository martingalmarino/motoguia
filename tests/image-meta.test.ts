import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  publicUrlToFilePath,
  readRasterImageMeta,
  type RasterImageType,
} from '../src/lib/seo/image-meta';

const blogDir = join(process.cwd(), 'public/images/blog');
const blogImages = readdirSync(blogDir).filter((name) =>
  /\.(jpe?g|png|webp|gif)$/i.test(name),
);

function expectedType(fileName: string): RasterImageType {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

describe('metadatos de imagen raster', () => {
  it('resuelve la ruta pública al archivo en public/', () => {
    expect(publicUrlToFilePath('/images/blog/demo.jpg')).toBe(
      join(process.cwd(), 'public/images/blog/demo.jpg'),
    );
    expect(publicUrlToFilePath('https://www.motoguia.com.ar/images/blog/demo.jpg')).toBe(
      join(process.cwd(), 'public/images/blog/demo.jpg'),
    );
  });

  it('lee type/width/height del JPEG de ejemplo del bug de og:image', () => {
    const meta = readRasterImageMeta(
      join(blogDir, 'distancia-seguridad-moto-ruta-ciudad-ley-24449.jpg'),
    );
    expect(meta).toEqual({
      type: 'image/jpeg',
      width: 1280,
      height: 720,
    });
  });

  it('lee todas las imágenes de posts del blog', () => {
    expect(blogImages.length).toBeGreaterThan(10);
    for (const name of blogImages) {
      const meta = readRasterImageMeta(join(blogDir, name));
      expect(meta.type).toBe(expectedType(name));
      expect(meta.width).toBeGreaterThanOrEqual(1200);
      expect(meta.height).toBeGreaterThan(0);
    }
  });
});
