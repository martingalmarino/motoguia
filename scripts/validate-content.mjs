import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { validateConcesionariasDir } from '../src/lib/concesionarias/schema.ts';

const root = process.cwd();
const errors = [];

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return [path];
  });
}

const files = walk(join(root, 'src')).filter((file) => /\.(md|astro|ts|json)$/.test(file));
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  if (/lorem ipsum/i.test(text)) errors.push(`${file}: lorem ipsum`);
  if (/javascript:/i.test(text)) errors.push(`${file}: javascript: URL`);
  if (/pub-0000000000000000/.test(text)) errors.push(`${file}: fake ads id`);
}

const motorcycles = readdirSync(join(root, 'src/content/motorcycles'));
const ids = new Set();
for (const file of motorcycles) {
  const text = readFileSync(join(root, 'src/content/motorcycles', file), 'utf8');
  const id = text.match(/^id: (.+)$/m)?.[1];
  if (!id) errors.push(`${file}: missing id`);
  if (id && ids.has(id)) errors.push(`duplicate id ${id}`);
  if (id) ids.add(id);
  if (/status: published/.test(text) && !/sourceIds:/.test(text)) {
    errors.push(`${file}: published without sources`);
  }
}

function frontmatterValue(text, name) {
  const raw = text.match(new RegExp(`^${name}: (.+)$`, 'm'))?.[1]?.trim();
  if (!raw) return null;
  if (raw.startsWith('"')) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw.slice(1, -1);
    }
  }
  return raw;
}

const seoSeen = { seoTitle: new Map(), seoDescription: new Map() };
const seoCollections = [
  { dir: 'motorcycles', strict: true },
  { dir: 'comparisons', strict: true },
  { dir: 'guides', strict: false },
  { dir: 'accessory-guides', strict: false },
];
for (const { dir, strict } of seoCollections) {
  for (const file of readdirSync(join(root, 'src/content', dir)).filter((name) => name.endsWith('.md'))) {
    const text = readFileSync(join(root, 'src/content', dir, file), 'utf8');
    if (!/^status: published$/m.test(text)) continue;
    const label = `${dir}/${file}`;
    const title = frontmatterValue(text, 'seoTitle');
    const description = frontmatterValue(text, 'seoDescription');
    if (!title) errors.push(`${label}: missing seoTitle`);
    if (!description) errors.push(`${label}: missing seoDescription`);
    if (strict && title && title.length > 60) errors.push(`${label}: seoTitle has ${title.length} chars (max 60)`);
    if (strict && description && (description.length < 110 || description.length > 160)) {
      errors.push(`${label}: seoDescription has ${description.length} chars (110-160)`);
    }
    for (const [key, value] of [['seoTitle', title], ['seoDescription', description]]) {
      if (!value) continue;
      const previous = seoSeen[key].get(value);
      if (previous) errors.push(`${label}: duplicate ${key} with ${previous}`);
      else seoSeen[key].set(value, label);
    }
    if (dir === 'motorcycles') {
      const id = file.replace(/\.md$/, '');
      if (!existsSync(join(root, 'public/images/og', `${id}.jpg`))) {
        errors.push(`${label}: missing share image public/images/og/${id}.jpg (run npm run og)`);
      }
    }
  }
}

const sourceIds = new Set(JSON.parse(readFileSync(join(root, 'src/data/sources.json'), 'utf8')).map((source) => source.id));
const aliases = JSON.parse(readFileSync(join(root, 'src/data/ranking-aliases.json'), 'utf8'));
const sameIds = (a, b) => a.length === b.length && a.every((id, index) => id === b[index]);
const rankings = readdirSync(join(root, 'src/content/rankings'))
  .filter((name) => name.endsWith('.json'))
  .map((file) => ({ file, data: JSON.parse(readFileSync(join(root, 'src/content/rankings', file), 'utf8')) }))
  .filter(({ data }) => data.status === 'published');

for (const { file, data } of rankings) {
  const label = `rankings/${file}`;
  const expectedId = `ranking-${file.replace(/\.json$/, '')}`;
  if (data.id !== expectedId) errors.push(`${label}: id should be ${expectedId}`);
  if (Number(data.periodEnd.slice(0, 4)) !== data.year) errors.push(`${label}: year does not match periodEnd`);
  if (data.periodStart > data.periodEnd) errors.push(`${label}: periodStart is after periodEnd`);
  for (const id of data.sourceIds) {
    if (!sourceIds.has(id)) errors.push(`${label}: unknown source ${id}`);
  }
  data.rows.forEach((row, index) => {
    const where = `${label} rank ${row.rank}`;
    if (row.rank !== index + 1) errors.push(`${where}: ranks must be consecutive from 1`);
    if (!(row.units > 0)) errors.push(`${where}: units must be positive`);
    if (index > 0 && row.units > data.rows[index - 1].units) errors.push(`${where}: units must not increase down the table`);
    for (const id of row.modelIds) {
      if (!ids.has(id)) errors.push(`${where}: unknown model ${id}`);
    }
    const alias = aliases[row.reportModelName];
    if (alias === undefined) {
      if (row.modelIds.length > 0) errors.push(`${where}: "${row.reportModelName}" is not in src/data/ranking-aliases.json`);
    } else if (!sameIds(alias, row.modelIds)) {
      errors.push(`${where}: modelIds differ from ranking-aliases.json for "${row.reportModelName}"`);
    }
  });
}

const byYear = new Map();
for (const { file, data } of rankings) {
  const group = byYear.get(data.year) ?? { summary: [], monthly: [] };
  (data.periodType === 'monthly' ? group.monthly : group.summary).push({ file, data });
  byYear.set(data.year, group);
}
const newest = (items) => [...items].sort((a, b) => b.data.periodEnd.localeCompare(a.data.periodEnd))[0];
for (const [year, group] of byYear) {
  const summary = newest(group.summary);
  const monthly = newest(group.monthly);
  if (!summary) {
    errors.push(`rankings ${year}: monthly ranking without a year-to-date ranking`);
    continue;
  }
  if (monthly && monthly.data.periodEnd !== summary.data.periodEnd) {
    errors.push(
      `rankings ${year}: latest monthly (${monthly.file}) and year-to-date (${summary.file}) must end on the same periodEnd`,
    );
  }
}

const warnings = [];
const STALE_WARNING_DAYS = 120;
for (const file of motorcycles.filter((name) => name.endsWith('.md'))) {
  const text = readFileSync(join(root, 'src/content/motorcycles', file), 'utf8');
  if (!/^status: published$/m.test(text)) continue;
  const observedAt = text.match(/^price:\n(?: {2}.*\n)*? {2}observedAt: (\d{4}-\d{2}-\d{2})/m)?.[1];
  if (!observedAt) continue;
  const days = Math.floor((Date.now() - Date.parse(observedAt)) / 86_400_000);
  if (days > STALE_WARNING_DAYS) warnings.push(`${file}: price observed ${days} days ago (${observedAt})`);
}
errors.push(...validateConcesionariasDir(join(root, 'src/data/concesionarias'), join(root, 'src/data/brands.json')));

if (warnings.length) console.warn(`validate-content warnings:\n${warnings.join('\n')}`);

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`validate-content: ${motorcycles.length} motorcycle files, no blockers`);
