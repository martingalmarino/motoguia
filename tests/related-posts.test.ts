import { describe, expect, it } from 'vitest';
import { relatedPostScore, selectRelatedPosts, type RelatedPostCandidate } from '../src/lib/content/related-posts';

function post(partial: Partial<RelatedPostCandidate> & Pick<RelatedPostCandidate, 'id'>): RelatedPostCandidate {
  return {
    pubDate: new Date('2026-11-01'),
    status: 'published',
    tags: [],
    relatedMotorcycles: [],
    ...partial,
  };
}

const current = post({
  id: 'actual',
  pubDate: new Date('2026-12-02'),
  category: 'Trámites',
  tags: ['vtv', 'tramites', 'documentacion', 'caba', 'provincia-de-buenos-aires'],
  relatedMotorcycles: ['honda-wave-110s', 'honda-xr300l-tornado'],
});

describe('puntaje de posts relacionados', () => {
  it('suma 3 por cada tag compartido, aunque uno lleve tilde', () => {
    const candidate = post({
      id: 'con-tilde',
      tags: ['Trámites', 'tramites', 'documentación', 'seguro'],
    });
    expect(relatedPostScore(current, candidate)).toBe(6);
  });

  it('suma 2 si comparten categoría, en minúsculas y sin tildes', () => {
    const candidate = post({ id: 'misma-categoria', category: 'tramites' });
    expect(relatedPostScore(current, candidate)).toBe(2);
    expect(relatedPostScore(current, post({ id: 'otra', category: 'Precios' }))).toBe(0);
    expect(relatedPostScore(current, post({ id: 'sin-categoria' }))).toBe(0);
  });

  it('suma 2 por cada moto compartida y no cuenta duplicados', () => {
    const candidate = post({
      id: 'motos',
      relatedMotorcycles: ['honda-wave-110s', 'Honda-Wave-110S', 'honda-xr300l-tornado', 'otra'],
    });
    expect(relatedPostScore(current, candidate)).toBe(4);
  });

  it('acumula tags, categoría y motos', () => {
    const candidate = post({
      id: 'todo',
      category: 'Trámites',
      tags: ['tramites'],
      relatedMotorcycles: ['honda-wave-110s'],
    });
    expect(relatedPostScore(current, candidate)).toBe(7);
  });
});

describe('selección de posts relacionados', () => {
  const pool = [
    current,
    post({
      id: 'papeles',
      pubDate: new Date('2026-12-04'),
      category: 'Trámites',
      tags: ['documentacion', 'licencia', 'caba', 'provincia-de-buenos-aires'],
    }),
    post({
      id: 'patentar',
      pubDate: new Date('2026-11-27'),
      category: 'Trámites',
      tags: ['patentamiento', 'tramites', 'documentacion'],
    }),
    post({
      id: 'seguro',
      pubDate: new Date('2026-11-25'),
      category: 'Trámites',
      tags: ['seguro', 'documentacion', 'tramites'],
    }),
    post({
      id: 'transferir',
      pubDate: new Date('2026-11-23'),
      category: 'Trámites',
      tags: ['tramites', 'documentacion'],
    }),
    post({
      id: 'aranceles',
      pubDate: new Date('2026-12-03'),
      category: 'Trámites',
      tags: ['tramites'],
    }),
    post({
      id: 'borrador',
      status: 'draft',
      category: 'Trámites',
      tags: ['vtv', 'tramites', 'documentacion'],
      relatedMotorcycles: ['honda-wave-110s', 'honda-xr300l-tornado'],
    }),
    post({
      id: 'revision',
      status: 'review',
      category: 'Trámites',
      tags: ['vtv', 'tramites', 'documentacion'],
    }),
    post({
      id: 'lanzamiento',
      pubDate: new Date('2026-12-03'),
      category: 'Lanzamiento',
      tags: ['triumph'],
    }),
  ];

  it('ordena por puntaje y, si empatan, por fecha más reciente', () => {
    expect(selectRelatedPosts(current, pool).map((item) => item.id)).toEqual([
      'papeles',
      'patentar',
      'seguro',
    ]);
  });

  it('excluye el post actual y los que no están publicados', () => {
    const ids = selectRelatedPosts(current, pool, 10).map((item) => item.id);
    expect(ids).not.toContain('actual');
    expect(ids).not.toContain('borrador');
    expect(ids).not.toContain('revision');
  });

  it('completa con los publicados más recientes si hay menos de tres con puntaje', () => {
    const lonely = post({ id: 'solo', tags: ['unico'], category: 'Mercado' });
    const candidates = [
      lonely,
      post({ id: 'afinidad', pubDate: new Date('2026-10-01'), tags: ['unico'] }),
      post({ id: 'reciente', pubDate: new Date('2026-12-01'), category: 'Lanzamiento' }),
      post({ id: 'medio', pubDate: new Date('2026-11-15'), category: 'Precios' }),
      post({ id: 'viejo', pubDate: new Date('2026-09-01'), category: 'Precios' }),
      post({ id: 'borrador-nuevo', status: 'draft', pubDate: new Date('2026-12-04') }),
    ];
    expect(selectRelatedPosts(lonely, candidates).map((item) => item.id)).toEqual([
      'afinidad',
      'reciente',
      'medio',
    ]);
  });

  it('usa solo los más recientes cuando nadie comparte señales', () => {
    const lonely = post({ id: 'solo', tags: ['unico'] });
    const candidates = [
      lonely,
      post({ id: 'b', pubDate: new Date('2026-11-02') }),
      post({ id: 'a', pubDate: new Date('2026-11-02') }),
      post({ id: 'nuevo', pubDate: new Date('2026-12-01') }),
    ];
    expect(selectRelatedPosts(lonely, candidates).map((item) => item.id)).toEqual(['nuevo', 'a', 'b']);
  });

  it('respeta un límite distinto de tres', () => {
    expect(selectRelatedPosts(current, pool, 1).map((item) => item.id)).toEqual(['papeles']);
  });

  it('desempata fechas que llegan como texto', () => {
    const base = post({ id: 'base', tags: ['comun'], category: 'Mercado' });
    const candidates = [
      base,
      post({ id: 'vieja', pubDate: '2026-10-01', tags: ['comun'] }),
      post({ id: 'nueva', pubDate: '2026-12-01', tags: ['comun'] }),
    ];
    expect(selectRelatedPosts(base, candidates, 1).map((item) => item.id)).toEqual(['nueva']);
  });
});
