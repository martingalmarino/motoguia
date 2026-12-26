#!/usr/bin/env node
/**
 * Avisa a IndexNow (Bing y el resto de motores participantes) las URLs
 * públicas que cambiaron en un deploy de producción.
 *
 * Uso:
 *   node scripts/indexnow.mjs
 *   node scripts/indexnow.mjs --urls "https://www.motoguia.com.ar/blog/"
 *   node scripts/indexnow.mjs --sha <commit> --base <commit-anterior>
 *   node scripts/indexnow.mjs --dry-run
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE_HOST = 'www.motoguia.com.ar';
export const SITE_ORIGIN = `https://${SITE_HOST}`;
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
export const INDEXNOW_BATCH_SIZE = 10_000;
export const BLOG_PAGE_SIZE = 12;
export const KEY_PATTERN = /^[a-f0-9]{32}$/;

const BLOG_CONTENT = /^src\/content\/blog\/([^/]+)\.md$/;
const FICHA_CONTENT = /^src\/content\/motorcycles\/([^/]+)\.md$/;
const BLOG_PAGES = /^src\/pages\/blog\//;
const FICHA_PAGES =
  /^src\/pages\/(?:motos\/(?:\[marca\]\/\[modelo\]|index|precios|\[cilindrada\]|tipo\/\[tipo\])|marcas\/(?:\[marca\]|index)|motos-chinas|motos-electricas)\.astro$/;

export function parseArgs(argv) {
  const args = { urls: null, sha: null, base: null, dryRun: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--help' || token === '-h') args.help = true;
    else if (token === '--dry-run') args.dryRun = true;
    else if (token === '--urls') args.urls = argv[++i] ?? '';
    else if (token.startsWith('--urls=')) args.urls = token.slice('--urls='.length);
    else if (token === '--sha') args.sha = argv[++i] ?? '';
    else if (token.startsWith('--sha=')) args.sha = token.slice('--sha='.length);
    else if (token === '--base') args.base = argv[++i] ?? '';
    else if (token.startsWith('--base=')) args.base = token.slice('--base='.length);
  }
  return args;
}

export function parseUrlList(raw) {
  if (!raw || !String(raw).trim()) return [];
  return [
    ...new Set(
      String(raw)
        .split(/[\s,]+/)
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => normalizePublicUrl(item))
        .filter(Boolean),
    ),
  ];
}

export function normalizePublicUrl(value) {
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  try {
    const url = trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? new URL(trimmed)
      : new URL(trimmed.startsWith('/') ? trimmed : `/${trimmed}`, SITE_ORIGIN);
    if (url.hostname !== SITE_HOST && url.hostname !== 'motoguia.com.ar') return null;
    url.protocol = 'https:';
    url.hostname = SITE_HOST;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export function absoluteUrl(pathname) {
  if (!pathname.startsWith('/')) pathname = `/${pathname}`;
  return `${SITE_ORIGIN}${pathname}`;
}

export function readIndexNowKey(root = process.cwd()) {
  const publicDir = join(root, 'public');
  const files = existsSync(publicDir) ? readdirSync(publicDir) : [];
  const match = files.find((name) => KEY_PATTERN.test(name.replace(/\.txt$/, '')) && name.endsWith('.txt'));
  if (!match) throw new Error('No hay un archivo IndexNow public/<clave>.txt con 32 hex.');
  const key = match.replace(/\.txt$/, '');
  const body = readFileSync(join(publicDir, match), 'utf8');
  if (body !== key) {
    throw new Error(`El archivo public/${match} tiene que contener exactamente la clave.`);
  }
  return { key, keyLocation: `${SITE_ORIGIN}/${key}.txt`, file: `public/${match}` };
}

export function frontmatterField(markdown, name) {
  const frontmatter = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const raw = frontmatter.match(new RegExp(`^${name}:\\s*(.+?)\\s*$`, 'm'))?.[1];
  if (!raw) return null;
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1);
  }
  return raw;
}

export function isPublished(markdown) {
  return frontmatterField(markdown, 'status') === 'published';
}

export function categorySlug(name) {
  return String(name)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function blogPostPath(slug) {
  return `/blog/${slug}/`;
}

export function fichaPath(brandSlug, modelId) {
  return `/motos/${brandSlug}/${modelId}/`;
}

export function blogArchivePath(page = 1) {
  if (page <= 1) return '/blog/';
  return `/blog/pagina/${page}/`;
}

export function blogCategoryPath(slug, page = 1) {
  const base = `/blog/categoria/${slug}/`;
  if (page <= 1) return base;
  return `${base}pagina/${page}/`;
}

export function paginatedPageNumbers(total, pageSize = BLOG_PAGE_SIZE) {
  if (total <= 0) return [];
  const pageCount = Math.ceil(total / pageSize);
  return Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => index + 2);
}

export function brandSlugFor(brandId, brands) {
  const brand = brands.find((item) => item.id === brandId);
  return brand?.slug ?? brandId;
}

export function mapBlogFile(path, markdown) {
  const match = path.match(BLOG_CONTENT);
  if (!match) return null;
  return {
    kind: 'blog',
    slug: match[1],
    published: markdown ? isPublished(markdown) : false,
    category: markdown ? frontmatterField(markdown, 'category') : null,
    path: blogPostPath(match[1]),
  };
}

export function mapFichaFile(path, markdown, brands) {
  const match = path.match(FICHA_CONTENT);
  if (!match) return null;
  const id = (markdown && frontmatterField(markdown, 'id')) || match[1];
  const brandId = (markdown && frontmatterField(markdown, 'brandId')) || id.split('-')[0];
  return {
    kind: 'ficha',
    id,
    published: markdown ? isPublished(markdown) : false,
    brandSlug: brandSlugFor(brandId, brands),
    path: fichaPath(brandSlugFor(brandId, brands), id),
  };
}

export function isBlogRelatedPath(path) {
  return BLOG_CONTENT.test(path) || BLOG_PAGES.test(path) || path === 'src/pages/index.astro';
}

export function isFichaRelatedPath(path) {
  return FICHA_CONTENT.test(path) || FICHA_PAGES.test(path);
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

export function gitShow(sha, path, cwd = process.cwd()) {
  try {
    return execFileSync('git', ['show', `${sha}:${path}`], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

export function ensureCommit(sha, cwd = process.cwd()) {
  try {
    git(['cat-file', '-e', `${sha}^{commit}`], cwd);
    return true;
  } catch {
    try {
      execFileSync('git', ['fetch', '--no-tags', 'origin', sha], {
        cwd,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      git(['cat-file', '-e', `${sha}^{commit}`], cwd);
      return true;
    } catch {
      return false;
    }
  }
}

export function gitChangedFiles(base, sha, cwd = process.cwd()) {
  const output = git(['diff', '--name-status', '--find-renames', `${base}`, sha], cwd);
  if (!output) return [];
  return output.split('\n').map((line) => {
    const parts = line.split('\t');
    const status = parts[0];
    if (status.startsWith('R') || status.startsWith('C')) {
      return { status: status[0], path: parts[2], previousPath: parts[1] };
    }
    return { status: status[0], path: parts[1], previousPath: null };
  });
}

export function listGitFiles(sha, prefix, cwd = process.cwd()) {
  try {
    const output = git(['ls-tree', '-r', '--name-only', sha, '--', prefix], cwd);
    return output ? output.split('\n').filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function loadBrands(root = process.cwd()) {
  return JSON.parse(readFileSync(join(root, 'src/data/brands.json'), 'utf8'));
}

function publishedBlogEntries(sha, cwd) {
  return listGitFiles(sha, 'src/content/blog', cwd)
    .filter((path) => BLOG_CONTENT.test(path))
    .map((path) => mapBlogFile(path, gitShow(sha, path, cwd)))
    .filter((entry) => entry?.published);
}

function publishedFichaEntries(sha, brands, cwd) {
  return listGitFiles(sha, 'src/content/motorcycles', cwd)
    .filter((path) => FICHA_CONTENT.test(path))
    .map((path) => mapFichaFile(path, gitShow(sha, path, cwd), brands))
    .filter((entry) => entry?.published);
}

function blogListingPaths(posts) {
  const paths = new Set(['/', '/blog/', '/blog/rss.xml']);
  for (const page of paginatedPageNumbers(posts.length)) paths.add(blogArchivePath(page));
  const counts = new Map();
  for (const post of posts) {
    if (!post.category) continue;
    const slug = categorySlug(post.category);
    if (!slug) continue;
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }
  for (const [slug, count] of counts) {
    paths.add(blogCategoryPath(slug));
    for (const page of paginatedPageNumbers(count)) paths.add(blogCategoryPath(slug, page));
  }
  return paths;
}

function fichaListingPaths(fichas) {
  const paths = new Set(['/motos/', '/motos/precios/', '/marcas/']);
  for (const ficha of fichas) paths.add(`/marcas/${ficha.brandSlug}/`);
  return paths;
}

/**
 * Traduce archivos cambiados a URLs públicas.
 * `live` son URLs que deberían responder 200; `removed` son URLs que ya no
 * existen como página (pueden redirigir).
 */
export function collectUrlsFromChanges({ changes, sha, base, brands, cwd = process.cwd() }) {
  const live = new Set();
  const removed = new Set();
  let postsChanged = false;
  let fichasChanged = false;
  let blogPagesChanged = false;
  let fichaPagesChanged = false;

  const consider = (path, previousPath, status) => {
    if (!path) return;
    if (isBlogRelatedPath(path) || (previousPath && isBlogRelatedPath(previousPath))) {
      if (BLOG_CONTENT.test(path) || (previousPath && BLOG_CONTENT.test(previousPath))) postsChanged = true;
      if (BLOG_PAGES.test(path) || path === 'src/pages/index.astro') blogPagesChanged = true;
    }
    if (isFichaRelatedPath(path) || (previousPath && isFichaRelatedPath(previousPath))) {
      if (FICHA_CONTENT.test(path) || (previousPath && FICHA_CONTENT.test(previousPath))) fichasChanged = true;
      if (FICHA_PAGES.test(path)) fichaPagesChanged = true;
    }

    const currentMarkdown = status === 'D' ? null : gitShow(sha, path, cwd);
    const previousMarkdown = previousPath
      ? gitShow(base, previousPath, cwd)
      : status === 'A'
        ? null
        : gitShow(base, path, cwd);

    const currentBlog = mapBlogFile(path, currentMarkdown);
    const previousBlog = mapBlogFile(previousPath || path, previousMarkdown);
    if (currentBlog?.published) live.add(absoluteUrl(currentBlog.path));
    if (previousBlog?.published && previousBlog.path !== currentBlog?.path) {
      removed.add(absoluteUrl(previousBlog.path));
    } else if (previousBlog?.published && !currentBlog?.published) {
      removed.add(absoluteUrl(previousBlog.path));
    }

    const currentFicha = mapFichaFile(path, currentMarkdown, brands);
    const previousFicha = mapFichaFile(previousPath || path, previousMarkdown, brands);
    if (currentFicha?.published) live.add(absoluteUrl(currentFicha.path));
    if (previousFicha?.published && previousFicha.path !== currentFicha?.path) {
      removed.add(absoluteUrl(previousFicha.path));
    } else if (previousFicha?.published && !currentFicha?.published) {
      removed.add(absoluteUrl(previousFicha.path));
    }
  };

  for (const change of changes) {
    consider(change.path, change.previousPath, change.status);
  }

  const currentPosts = publishedBlogEntries(sha, cwd);
  const currentFichas = publishedFichaEntries(sha, brands, cwd);

  if (postsChanged || blogPagesChanged) {
    for (const path of blogListingPaths(currentPosts)) live.add(absoluteUrl(path));
    if (blogPagesChanged) {
      for (const post of currentPosts) live.add(absoluteUrl(post.path));
    }
  }

  if (fichasChanged || fichaPagesChanged) {
    for (const path of fichaListingPaths(currentFichas)) live.add(absoluteUrl(path));
    if (fichaPagesChanged) {
      for (const ficha of currentFichas) live.add(absoluteUrl(ficha.path));
    }
  }

  return {
    live: [...live],
    removed: [...removed].filter((url) => !live.has(url)),
    postsChanged: postsChanged || blogPagesChanged,
    fichasChanged: fichasChanged || fichaPagesChanged,
  };
}

export function parseSitemapLocs(xml) {
  return [...String(xml).matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((match) => match[1].trim());
}

export async function fetchSitemapUrls(fetchImpl = fetch) {
  const urls = new Set([absoluteUrl('/sitemap-index.xml'), absoluteUrl('/sitemap-0.xml')]);
  try {
    const response = await fetchImpl(absoluteUrl('/sitemap-index.xml'), {
      redirect: 'manual',
      headers: { 'User-Agent': 'MotoGuia-IndexNow/1.0' },
    });
    if (response.status === 200) {
      for (const loc of parseSitemapLocs(await response.text())) {
        const normalized = normalizePublicUrl(loc);
        if (normalized) urls.add(normalized);
      }
    }
  } catch {
    // El fallback de sitemap-index y sitemap-0 alcanza.
  }
  return [...urls];
}

export function classifyStatus(status, { removed = false } = {}) {
  if (status === 200) return 'submit';
  if (removed && (status === 301 || status === 308)) return 'submit';
  return 'skip';
}

export async function checkUrl(url, fetchImpl = fetch) {
  const request = async (method) =>
    fetchImpl(url, {
      method,
      redirect: 'manual',
      headers: { 'User-Agent': 'MotoGuia-IndexNow/1.0' },
    });
  try {
    let response = await request('HEAD');
    if (response.status === 405 || response.status === 501) response = await request('GET');
    return response.status;
  } catch {
    return 0;
  }
}

export async function filterSubmittableUrls({ live, removed, fetchImpl = fetch, log = console.log }) {
  const accepted = [];
  for (const url of live) {
    const status = await checkUrl(url, fetchImpl);
    const decision = classifyStatus(status, { removed: false });
    log(`${decision === 'submit' ? 'OK' : 'SKIP'} ${status} ${url}`);
    if (decision === 'submit') accepted.push(url);
  }
  for (const url of removed) {
    const status = await checkUrl(url, fetchImpl);
    const decision = classifyStatus(status, { removed: true });
    log(`${decision === 'submit' ? 'OK' : 'SKIP'} ${status} ${url} (eliminada)`);
    if (decision === 'submit') accepted.push(url);
  }
  return [...new Set(accepted)];
}

export function chunk(items, size = INDEXNOW_BATCH_SIZE) {
  const batches = [];
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));
  return batches;
}

export function buildIndexNowPayload({ key, keyLocation, urlList }) {
  return {
    host: SITE_HOST,
    key,
    keyLocation,
    urlList,
  };
}

export async function submitIndexNowBatches({
  urls,
  key,
  keyLocation,
  fetchImpl = fetch,
  log = console.log,
  warn = console.warn,
}) {
  if (urls.length === 0) {
    log('IndexNow: no hay URLs para enviar.');
    return [];
  }
  const results = [];
  for (const [index, batch] of chunk(urls).entries()) {
    const payload = buildIndexNowPayload({ key, keyLocation, urlList: batch });
    try {
      const response = await fetchImpl(INDEXNOW_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(payload),
      });
      const body = await response.text();
      log(`IndexNow lote ${index + 1}: HTTP ${response.status} (${batch.length} URLs)`);
      if (response.status < 200 || response.status >= 300) {
        warn(`IndexNow respondió ${response.status}: ${body || '(sin cuerpo)'}`);
      }
      results.push({ status: response.status, count: batch.length, body });
    } catch (error) {
      warn(`IndexNow no respondió: ${error instanceof Error ? error.message : String(error)}`);
      results.push({ status: 0, count: batch.length, body: '' });
    }
  }
  return results;
}

export async function findPreviousProductionSha({
  repo,
  token,
  currentSha,
  fetchImpl = fetch,
}) {
  if (!repo || !token) return null;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'MotoGuia-IndexNow',
  };
  try {
    const response = await fetchImpl(
      `https://api.github.com/repos/${repo}/deployments?environment=Production&per_page=30`,
      { headers },
    );
    if (!response.ok) return null;
    const deployments = await response.json();
    for (const deployment of deployments) {
      if (!deployment?.sha || deployment.sha === currentSha) continue;
      const statusesResponse = await fetchImpl(
        `https://api.github.com/repos/${repo}/deployments/${deployment.id}/statuses?per_page=20`,
        { headers },
      );
      if (!statusesResponse.ok) continue;
      const statuses = await statusesResponse.json();
      if (statuses.some((status) => status.state === 'success')) return deployment.sha;
    }
  } catch {
    return null;
  }
  return null;
}

export function resolveBaseSha({ explicitBase, previousProductionSha, sha, cwd = process.cwd() }) {
  if (explicitBase) return explicitBase;
  if (previousProductionSha) return previousProductionSha;
  try {
    return git(['rev-parse', `${sha}^`], cwd);
  } catch {
    return null;
  }
}

function printHelp() {
  console.log(`IndexNow para ${SITE_HOST}

  node scripts/indexnow.mjs [--sha <commit>] [--base <commit>] [--urls <lista>] [--dry-run]

Sin --urls detecta cambios de blog y fichas entre el commit desplegado y el
deploy de producción anterior (o el commit padre).`);
}

export async function run(argv = process.argv.slice(2), env = process.env, io = console) {
  const args = parseArgs(argv);
  if (args.help) {
    printHelp();
    return 0;
  }

  const cwd = process.cwd();
  const { key, keyLocation } = readIndexNowKey(cwd);
  const sha = args.sha || env.INDEXNOW_SHA || env.GITHUB_SHA || git(['rev-parse', 'HEAD'], cwd);
  const manualUrls = parseUrlList(args.urls ?? env.INDEXNOW_URLS ?? '');

  let live = [];
  let removed = [];

  if (manualUrls.length > 0) {
    io.log(`Envío manual: ${manualUrls.length} URL(s).`);
    live = manualUrls;
  } else {
    const previous = await findPreviousProductionSha({
      repo: env.GITHUB_REPOSITORY,
      token: env.GITHUB_TOKEN,
      currentSha: sha,
    });
    const base = resolveBaseSha({
      explicitBase: args.base || env.INDEXNOW_BASE || null,
      previousProductionSha: previous,
      sha,
      cwd,
    });
    if (!base) {
      io.warn('No se pudo resolver el commit anterior; no se envía nada.');
      return 0;
    }
    ensureCommit(sha, cwd);
    ensureCommit(base, cwd);
    io.log(`Comparando ${base} → ${sha}`);
    const brands = loadBrands(cwd);
    const changes = gitChangedFiles(base, sha, cwd);
    const collected = collectUrlsFromChanges({ changes, sha, base, brands, cwd });
    live = collected.live;
    removed = collected.removed;
    if (collected.postsChanged) {
      const sitemaps = await fetchSitemapUrls();
      live = [...new Set([...live, ...sitemaps])];
    }
    io.log(`Candidatas: ${live.length} vigentes, ${removed.length} eliminadas.`);
  }

  const urls = await filterSubmittableUrls({ live, removed, log: io.log });
  io.log(`URLs a enviar: ${urls.length}`);
  if (args.dryRun || env.INDEXNOW_DRY_RUN === '1') {
    io.log('Dry-run: no se llama a IndexNow.');
    for (const url of urls) io.log(`  ${url}`);
    return 0;
  }

  await submitIndexNowBatches({
    urls,
    key,
    keyLocation,
    log: io.log,
    warn: io.warn,
  });
  return 0;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  run().catch((error) => {
    console.warn(`IndexNow: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 0;
  });
}
