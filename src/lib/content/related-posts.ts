import { fold } from '../format';

export interface RelatedPostCandidate {
  id: string;
  pubDate: Date | string;
  status: string;
  category?: string;
  tags: readonly string[];
  relatedMotorcycles: readonly string[];
}

const TAG_POINTS = 3;
const CATEGORY_POINTS = 2;
const MOTORCYCLE_POINTS = 2;

function tokens(values: readonly string[]): Set<string> {
  const set = new Set<string>();
  for (const value of values) {
    const token = fold(value);
    if (token) set.add(token);
  }
  return set;
}

function sharedCount(left: readonly string[], right: readonly string[]): number {
  const known = tokens(left);
  let count = 0;
  for (const token of tokens(right)) {
    if (known.has(token)) count += 1;
  }
  return count;
}

export function relatedPostScore(current: RelatedPostCandidate, candidate: RelatedPostCandidate): number {
  let score = sharedCount(current.tags, candidate.tags) * TAG_POINTS;
  const currentCategory = current.category ? fold(current.category) : '';
  const candidateCategory = candidate.category ? fold(candidate.category) : '';
  if (currentCategory && currentCategory === candidateCategory) score += CATEGORY_POINTS;
  score += sharedCount(current.relatedMotorcycles, candidate.relatedMotorcycles) * MOTORCYCLE_POINTS;
  return score;
}

function timestamp(value: Date | string): number {
  return value instanceof Date ? value.valueOf() : new Date(value).valueOf();
}

function byDateThenId(a: RelatedPostCandidate, b: RelatedPostCandidate): number {
  const byDate = timestamp(b.pubDate) - timestamp(a.pubDate);
  if (byDate !== 0) return byDate;
  return a.id.localeCompare(b.id);
}

/**
 * Elige hasta `limit` posts relacionados entre los publicados.
 * Suma 3 por cada tag compartido, 2 si comparten categoría y 2 por cada
 * moto de `relatedMotorcycles`. Tags, categorías y motos se comparan en
 * minúsculas y sin tildes. Orden: puntaje descendente y, si empatan, la
 * fecha de publicación más reciente. Si faltan para llegar a `limit`,
 * completa con los publicados más recientes.
 */
export function selectRelatedPosts(
  current: RelatedPostCandidate,
  posts: readonly RelatedPostCandidate[],
  limit = 3,
): RelatedPostCandidate[] {
  const others = posts.filter((post) => post.id !== current.id && post.status === 'published');
  const ranked = others
    .map((post) => ({ post, score: relatedPostScore(current, post) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || byDateThenId(a.post, b.post));

  const picked = ranked.slice(0, limit).map((item) => item.post);
  if (picked.length >= limit) return picked;

  const pickedIds = new Set(picked.map((post) => post.id));
  const fillers = others.filter((post) => !pickedIds.has(post.id)).sort(byDateThenId);
  return [...picked, ...fillers].slice(0, limit);
}
