# /resources: EU AI Act resources

Static, SEO-first reference pages served at `https://ailedger.dev/resources/`:

| URL | Source body |
|---|---|
| `/resources/` | `pages/hub.html` |
| `/resources/eu-ai-act-article-12-logging-checklist/` | `pages/article-12-checklist.html` |
| `/resources/is-my-ai-system-high-risk/` | `pages/high-risk-classifier.html` |
| `/resources/eu-ai-act-timeline/` | `pages/timeline.html` |
| `/resources/fria-article-27-guide/` | `pages/fria-guide.html` |

`scripts/build-resources.mjs` renders them into `public/resources/` (gitignored)
on every `npm run build` / `npm run dev`. `scripts/seo.mjs` stamps each page's
sitemap `lastmod` from `dateModified` and `seo:check` fails if a page is
missing, unlisted, or not self-canonical.

## Where facts live

Everything date- or status-dependent lives in **`content.json`**, so most updates
touch only that file:

- `lastReviewed`: the date someone last checked every page against the law.
  Shown at the top of every page.
- `timeline[]`: application dates, in date order (the build enforces order and
  date format). The entry with `"highlight": true` drives the
  `{{HIGH_RISK_DATE}}` token used across all pages, so if the Annex III date
  moves, change it there and every page follows.
- `watchlist[]`: pending Commission/AI Office items. Rendered on the hub and
  timeline, and inline via `{{WATCH:<key>}}`. When an item is finalised, update
  its `status` (or remove it and edit the prose that cited it).
- `sources[]`: official links; every timeline/watchlist entry must cite one.
- `pages[]`: SEO metadata. Bump a page's `dateModified` whenever its rendered
  content changes. That moves its sitemap `lastmod` and `article:modified_time`.

Prose that states the law (article numbers, who must do what) lives in
`pages/*.html`. Edit it when the law itself changes, not when a date moves.

## Review routine

A scheduled task reviews these pages weekly. Each run:

1. Checks for changes since `lastReviewed`: amendments to Regulation (EU)
   2024/1689 or 2026/1744 in the Official Journal, Commission guidelines
   (Article 6 classification, high-risk obligations), the AI Office FRIA template,
   harmonised standards, and any new delay or "stop the clock" proposal. Official
   sources (EUR-Lex, the AI Act Service Desk, digital-strategy.ec.europa.eu) win
   over commentary.
2. If something changed: edits `content.json` and/or `pages/*.html`, bumps
   `lastReviewed` and the affected pages' `dateModified`, opens a PR, and merges
   once the Deploy workflow's gates pass. Commit messages say what changed and
   cite the source.
3. If nothing changed: bumps only `lastReviewed`, and only once it is more than
   30 days old, so the "last reviewed" line stays honest without weekly noise.

Never state a deadline or obligation without an official source. If sources
conflict or a change is ambiguous, leave the page as it is and flag it to Jake.
