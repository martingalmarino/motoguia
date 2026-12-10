import { describe, expect, it } from 'vitest';
import { accessoryGuideSchema } from '../src/lib/content/schema';

const base = {
  title: 'Cómo elegir un casco de moto',
  description: 'Descripción de la guía',
  author: 'Redacción MotoGuía AR',
  editor: 'Redacción MotoGuía AR',
  status: 'published' as const,
  indexable: true,
  publishedAt: new Date('2026-09-18'),
  reviewedAt: new Date('2026-09-18'),
  sourceIds: [] as string[],
  relatedModelIds: ['honda-wave-110s'],
  relatedArticleIds: ['guantes-impermeables-moto'],
  seoTitle: 'Cómo elegir un casco de moto',
  seoDescription: 'Descripción para el buscador',
  accessoryCategoryIds: ['helmets'],
};

describe('esquema de guías de accesorios', () => {
  it('acepta una guía sin preguntas, portada ni afiliados', () => {
    const parsed = accessoryGuideSchema.parse(base);
    expect(parsed.faqs).toBeUndefined();
    expect(parsed.cover).toBeUndefined();
    expect(parsed.hasAffiliateLinks).toBeUndefined();
    expect(parsed.accessoryCategoryIds).toEqual(['helmets']);
  });

  it('guarda preguntas, portada y aviso de afiliados', () => {
    const parsed = accessoryGuideSchema.parse({
      ...base,
      faqs: [{ q: '¿El acompañante también tiene que usar casco?', a: 'Sí. La ley lo exige para todos los ocupantes.' }],
      cover: {
        src: '/images/accesorios/casco.jpg',
        alt: 'Casco integral apoyado sobre una mesa',
        credit: 'Wikimedia Commons',
      },
      hasAffiliateLinks: true,
    });
    expect(parsed.faqs?.[0]?.q).toBe('¿El acompañante también tiene que usar casco?');
    expect(parsed.cover?.credit).toBe('Wikimedia Commons');
    expect(parsed.hasAffiliateLinks).toBe(true);
  });

  it('rechaza una pregunta vacía, una portada sin texto alternativo y una ruta externa', () => {
    expect(accessoryGuideSchema.safeParse({ ...base, faqs: [{ q: '', a: 'Respuesta' }] }).success).toBe(false);
    expect(accessoryGuideSchema.safeParse({ ...base, faqs: [{ q: 'Pregunta', a: ' ' }] }).success).toBe(false);
    expect(
      accessoryGuideSchema.safeParse({
        ...base,
        cover: { src: '/images/accesorios/casco.jpg', alt: '', credit: 'Archivo' },
      }).success,
    ).toBe(false);
    expect(
      accessoryGuideSchema.safeParse({
        ...base,
        cover: { src: 'https://ejemplo.com/casco.jpg', alt: 'Casco', credit: 'Archivo' },
      }).success,
    ).toBe(false);
  });
});
