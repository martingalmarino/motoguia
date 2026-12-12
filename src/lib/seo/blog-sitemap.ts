import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { blogCategories, readBlogPostMeta, type BlogCategory } from '../content/blog-archive';

let cache: BlogCategory[] | undefined;

/** Categorías de notas publicadas, leídas del frontmatter para el filtro del sitemap. */
export function publishedBlogCategories(): BlogCategory[] {
  if (cache) return cache;
  const dir = join(process.cwd(), 'src/content/blog');
  const posts = readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => readBlogPostMeta(readFileSync(join(dir, name), 'utf8')))
    .filter((post) => post.published);
  cache = blogCategories(posts);
  return cache;
}
