// Renders the static /resources pages (EU AI Act resources) into public/resources/.
//
// Sources of truth, all in landing/resources/:
//   content.json  - the facts that change: dates, timeline, watchlist, sources,
//                   per-page metadata and lastReviewed. Update this first.
//   pages/*.html  - page bodies (hand-written prose + markup) with {{TOKENS}}.
//   layout.html   - shared shell (head, SEO tags, nav, footer).
//   resources.css - shared styles, copied as-is.
//
// Output (public/resources/**) is gitignored and rebuilt on every build/dev,
// the same way public/charter/ is. The build fails if any {{TOKEN}} is left
// unresolved, so a bad edit to content.json or a page can't ship silently.
//
// No dependencies: runs on plain Node 22.

import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const landingRoot = resolve(here, '..');
const srcDir = join(landingRoot, 'resources');
const outDir = join(landingRoot, 'public', 'resources');
const SITE = 'https://ailedger.dev';

const content = JSON.parse(readFileSync(join(srcDir, 'content.json'), 'utf8'));
const layout = readFileSync(join(srcDir, 'layout.html'), 'utf8');

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const isoOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
function human(iso) {
  if (!isoOk(iso)) throw new Error(`resources: bad date "${iso}" (want YYYY-MM-DD)`);
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const sourceById = new Map(content.sources.map((s) => [s.id, s]));
function source(id) {
  const s = sourceById.get(id);
  if (!s) throw new Error(`resources: unknown source id "${id}"`);
  return s;
}
const pageUrl = (p) => `${SITE}/resources/${p.slug ? `${p.slug}/` : ''}`;

// ---- validation: catch bad facts before they render ----
if (!isoOk(content.lastReviewed)) throw new Error('resources: lastReviewed must be YYYY-MM-DD');
let prev = '';
for (const t of content.timeline) {
  if (!isoOk(t.date)) throw new Error(`resources: bad timeline date ${t.date}`);
  if (t.date < prev) throw new Error(`resources: timeline must be in date order (${t.date} after ${prev})`);
  prev = t.date;
  source(t.source);
}
for (const w of content.watchlist) source(w.source);

const today = new Date().toISOString().slice(0, 10);
const nextEvent = content.timeline.find((t) => t.date >= today) || content.timeline[content.timeline.length - 1];
const nextHighRisk = content.timeline.find((t) => t.highlight) || nextEvent;

// ---- rendered fragments shared across pages ----
function timelineTable() {
  const rows = content.timeline.map((t) => {
    const cls = [t.date < today ? 'past' : '', t.highlight ? 'highlight' : ''].filter(Boolean).join(' ');
    const s = source(t.source);
    return `      <tr data-date="${t.date}"${cls ? ` class="${cls}"` : ''}>
        <td class="date"><time datetime="${t.date}">${human(t.date)}</time></td>
        <td><strong>${esc(t.title)}</strong>${t.date === nextEvent.date ? ' <span class="tag tag--next">Next</span>' : ''}<br />${esc(t.detail)} <a href="${esc(s.url)}" aria-label="Source: ${esc(s.title)}">Source</a></td>
      </tr>`;
  });
  return `<div class="table-wrap">
  <table>
    <thead><tr><th scope="col">Date</th><th scope="col">What applies</th></tr></thead>
    <tbody>
${rows.join('\n')}
    </tbody>
  </table>
</div>`;
}

function watchlist() {
  return `<ul>
${content.watchlist
  .map((w) => `  <li><strong>${esc(w.item)}.</strong> ${esc(w.status)} <a href="${esc(source(w.source).url)}">Source</a></li>`)
  .join('\n')}
</ul>`;
}

function pageRows() {
  return `<ul class="rows">
${content.pages
  .filter((p) => p.slug)
  .map(
    (p) => `  <li><a class="ds-focus" href="/resources/${p.slug}/"><span class="kind">${esc(p.eyebrow)}</span><span><span class="name">${esc(p.headline)}</span>${esc(p.description)}</span><span class="arrow" aria-hidden="true">→</span></a></li>`,
  )
  .join('\n')}
</ul>`;
}

function tokens(page) {
  const map = {
    LAST_REVIEWED: human(content.lastReviewed),
    LAST_REVIEWED_ISO: content.lastReviewed,
    TIMELINE_TABLE: timelineTable(),
    WATCHLIST: watchlist(),
    PAGE_ROWS: pageRows(),
    NEXT_EVENT_DATE: human(nextEvent.date),
    NEXT_EVENT_ISO: nextEvent.date,
    NEXT_EVENT_TITLE: esc(nextEvent.title),
    HIGH_RISK_DATE: human(nextHighRisk.date),
    HIGH_RISK_ISO: nextHighRisk.date,
  };
  for (const w of content.watchlist) map[`WATCH:${w.key}`] = esc(w.status);
  map.PAGE_URL = pageUrl(page);
  return map;
}

function fill(template, map) {
  return template.replace(/\{\{([A-Z_]+(?::[a-z0-9-]+)?)\}\}/g, (m, key) => (key in map ? map[key] : m));
}

function jsonLd(page) {
  const url = pageUrl(page);
  const org = { '@type': 'Organization', '@id': `${SITE}/#org`, name: 'aiLedger', alternateName: ['AI Ledger', 'AILedger'], url: `${SITE}/` };
  const crumbs = [
    { '@type': 'ListItem', position: 1, name: 'aiLedger', item: `${SITE}/` },
    { '@type': 'ListItem', position: 2, name: 'Resources', item: `${SITE}/resources/` },
  ];
  if (page.slug) crumbs.push({ '@type': 'ListItem', position: 3, name: page.headline, item: url });
  const main = page.slug
    ? {
        '@context': 'https://schema.org',
        '@type': 'TechArticle',
        headline: page.headline,
        description: page.description,
        url,
        mainEntityOfPage: url,
        inLanguage: 'en',
        datePublished: page.datePublished || '2026-12-12',
        dateModified: page.dateModified,
        author: org,
        publisher: org,
        about: { '@type': 'Legislation', name: 'Regulation (EU) 2024/1689 (Artificial Intelligence Act)', legislationIdentifier: 'Regulation (EU) 2024/1689' },
        isPartOf: { '@type': 'CollectionPage', '@id': `${SITE}/resources/` },
      }
    : {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        '@id': url,
        name: page.headline,
        description: page.description,
        url,
        dateModified: page.dateModified,
        publisher: org,
        hasPart: content.pages.filter((p) => p.slug).map((p) => ({ '@type': 'TechArticle', headline: p.headline, url: pageUrl(p) })),
      };
  const bc = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs };
  const tag = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
  return `${tag(main)}\n${tag(bc)}`;
}

function breadcrumb(page) {
  if (!page.slug) return '';
  return `<ol class="crumbs" aria-label="Breadcrumb"><li><a href="/">aiLedger</a></li><li><a href="/resources/">Resources</a></li><li aria-current="page">${esc(page.headline)}</li></ol>`;
}

function sourcesList(page) {
  const ids = page.sources && page.sources.length ? page.sources : content.sources.map((s) => s.id);
  return ids.map((id) => `    <li><a href="${esc(source(id).url)}">${esc(source(id).title)}</a></li>`).join('\n');
}

// ---- render ----
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
copyFileSync(join(srcDir, 'resources.css'), join(outDir, 'resources.css'));

for (const page of content.pages) {
  if (!isoOk(page.dateModified)) throw new Error(`resources: bad dateModified on "${page.slug || 'hub'}"`);
  const body = fill(readFileSync(join(srcDir, 'pages', page.file), 'utf8'), tokens(page));
  let html = fill(layout, {
    TITLE: esc(page.title),
    DESCRIPTION: esc(page.description),
    CANONICAL: pageUrl(page),
    DATE_MODIFIED: page.dateModified,
    JSONLD: jsonLd(page),
    BREADCRUMB: breadcrumb(page),
    EYEBROW: esc(page.eyebrow),
    HEADLINE: esc(page.headline),
    LAST_REVIEWED: human(content.lastReviewed),
    LAST_REVIEWED_ISO: content.lastReviewed,
    BODY: body.trim(),
    SOURCES: sourcesList(page),
  });
  // Mark the current page in the nav.
  const href = `/resources/${page.slug ? `${page.slug}/` : ''}`;
  html = html.replace(`<a class="ds-focus" href="${href}">`, `<a class="ds-focus" href="${href}" aria-current="page">`);

  const left = html.match(/\{\{[^}]+\}\}/g);
  if (left) throw new Error(`resources: unresolved tokens in ${page.file}: ${[...new Set(left)].join(', ')}`);

  const dir = page.slug ? join(outDir, page.slug) : outDir;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
}

console.log(`resources: rendered ${content.pages.length} pages (last reviewed ${content.lastReviewed}, next date ${nextEvent.date})`);
