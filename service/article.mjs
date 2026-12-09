/**
 * From an article brief (JSON) to a Word document and its SharePoint path.
 *
 * The brief is what an assistant produces; this file checks it, fills in what
 * can be derived (slug, dates, read time), fetches the hero image, and hands a
 * spec to the shared page builder in content/lib/article-page.mjs, so a
 * service-written article is the same document the generator would write.
 *
 * The zod schemas here are the one description of the contract: the OpenAPI
 * document (openapi.mjs) and the MCP tools (mcp.mjs) are generated from them.
 */
import { z } from 'zod';
import { articlePage, SECTIONS, TOPICS } from '../content/lib/article-page.mjs';
import { toBuffer } from '../content/lib/word.mjs';
import { BadRequest } from './errors.mjs';

// Duplicated in blocks/article-list/article-list.js on purpose: the block is
// browser code served from the site and cannot import from service/.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const WORDS_PER_MINUTE = 200;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const PLACEHOLDER_IMAGE = 'article.jpg';

// ---------------------------------------------------------------------------
// The brief

const bulletItem = z.union([
  z.string().min(1),
  z.object({ lead: z.string().min(1), rest: z.string() }).strict(),
], { errorMap: () => ({ message: 'a bullet is a string or {lead, rest}' }) });

// Each shape is strict so that a mixed item such as {heading, bullets} is
// rejected instead of silently rendering as one or the other.
const bodyItem = z.union([
  z.string().min(1),
  z.object({ heading: z.string().min(1) }).strict(),
  z.object({ bullets: z.array(bulletItem).min(1) }).strict(),
], { errorMap: () => ({ message: 'a body item is a string, {heading}, or {bullets}' }) });

export const articleBriefSchema = z.object({
  title: z.string().min(8).max(160),
  section: z.enum(SECTIONS),
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'kebab-case, lowercase').optional()
    .describe('Derived from the title when omitted.'),
  topics: z.array(z.enum(TOPICS)).min(1).max(6),
  standfirst: z.string().min(10).max(400),
  body: z.array(bodyItem).min(1)
    .describe('Paragraphs as strings, {"heading": "..."} for a section label, {"bullets": [...]} for a list.'),
  author: z.object({
    name: z.string().min(2),
    role: z.string().default(''),
    path: z.string().regex(/^\/authors\/[a-z0-9-]+$/).optional().describe('Derived from the name when omitted.'),
  }),
  // z.string().date() accepts only a real calendar date written YYYY-MM-DD.
  published: z.string().date('a calendar date, YYYY-MM-DD').optional()
    .describe('Today (Sydney) when omitted.'),
  readTime: z.string().optional().describe('For example "3 mins"; estimated from the body when omitted.'),
  image: z.object({
    url: z.string().url().refine((url) => url.startsWith('https://'), 'an https:// URL'),
    alt: z.string().default(''),
  }).optional(),
  overwrite: z.boolean().default(false)
    .describe('Replace an existing document at the same path instead of failing.'),
});

/** What createArticle returns. */
export const articleResultSchema = z.object({
  path: z.string().describe('The page path, for example /economics/2026/12/slug.'),
  document: z.object({
    location: z.enum(['sharepoint', 'local']),
    editUrl: z.string(),
    previewable: z.boolean(),
  }),
  preview: z.object({ url: z.string(), status: z.number().optional() }).nullable()
    .describe('Null when the document went to local storage.'),
  readTime: z.string(),
  published: z.string(),
  warnings: z.array(z.string()),
});

/** A path like /economics/2026/12/slug and nothing else. */
export const pagePathSchema = z.string()
  .regex(new RegExp(`^/(${SECTIONS.join('|')})/\\d{4}/\\d{2}/[a-z0-9]+(-[a-z0-9]+)*$`), 'an article path such as /economics/2026/12/slug');

// ---------------------------------------------------------------------------
// Derived values

/** "Review of RBNZ December 2026" -> "review-of-rbnz-december-2026" */
export function slugify(title) {
  return title.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80)
    .replace(/-$/, '');
}

/** "/authors/kelly-eckhold" from a name, when the brief gives no author page. */
const authorPath = (name) => `/authors/${slugify(name)}`;

/** Rough read time from the body's word count, the way the live site shows it. */
export function estimateReadTime(body) {
  const words = body.map((item) => {
    if (typeof item === 'string') return item;
    if (item.heading) return item.heading;
    return item.bullets.map((b) => (typeof b === 'string' ? b : `${b.lead} ${b.rest}`)).join(' ');
  }).join(' ').split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / WORDS_PER_MINUTE));
  return `${minutes} ${minutes === 1 ? 'min' : 'mins'}`;
}

// Articles are written for an Australian site, so "today" and the clock are Sydney's.
const SYDNEY_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' });
const SYDNEY_TIME = new Intl.DateTimeFormat('en-AU', {
  timeZone: 'Australia/Sydney', hour: '2-digit', minute: '2-digit', hour12: false,
});

/**
 * The two date forms the pages use: ISO for metadata, "14:05 December 09 2026"
 * for the header. The live site shows a time next to the date and the brief
 * has none, so the header carries the current Sydney time.
 */
export function articleDates(published, now = new Date()) {
  const iso = published || SYDNEY_DATE.format(now);
  const [yyyy, mm, dd] = iso.split('-');
  const display = `${SYDNEY_TIME.format(now)} ${MONTHS[Number(mm) - 1]} ${dd} ${yyyy}`;
  return {
    iso, yyyy, mm, display,
  };
}

// ---------------------------------------------------------------------------
// The hero image

/**
 * Fetch the hero image. A host outside the allow-list is the caller's mistake
 * and fails; a missing, unreachable or oversized image falls back to the
 * placeholder with a warning, so a broken link never blocks an article.
 */
async function fetchImage(image, allowedHosts, warnings) {
  if (!image) {
    warnings.push('No image supplied; a placeholder image was used.');
    return PLACEHOLDER_IMAGE;
  }
  const { hostname } = new URL(image.url);
  if (allowedHosts.length && !allowedHosts.includes(hostname)) {
    throw new BadRequest(`image host ${hostname} is not allowed; use one of ${allowedHosts.join(', ')}`);
  }
  try {
    const response = await fetch(image.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const type = response.headers.get('content-type') || '';
    if (!/image\/(jpeg|png)/.test(type)) throw new Error(`unsupported type ${type}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > MAX_IMAGE_BYTES) throw new Error('larger than 4 MB');
    return bytes;
  } catch (error) {
    warnings.push(`Image ${image.url} could not be used (${error.message}); a placeholder image was used.`);
    return PLACEHOLDER_IMAGE;
  }
}

// ---------------------------------------------------------------------------
// The document

/**
 * The page path and the document's path inside the content folder, from a
 * validated brief. Separate from buildArticle so the overwrite check can run
 * before the (slower) image fetch and document build.
 */
export function articlePaths(brief) {
  const slug = brief.slug || slugify(brief.title);
  if (!slug) {
    throw new BadRequest('the title gives no usable slug (no letters or digits); pass "slug" explicitly');
  }
  const { yyyy, mm } = articleDates(brief.published);
  const pagePath = `/${brief.section}/${yyyy}/${mm}/${slug}`;
  return { slug, pagePath, filePath: `${pagePath.slice(1)}.docx` };
}

/**
 * Build the document for a validated brief.
 * @param {object} brief the output of articleBriefSchema.parse
 * @param {{ imageHosts: string[] }} options
 * @returns {{ pagePath: string, filePath: string, bytes: Buffer, warnings: string[], spec }}
 */
export async function buildArticle(brief, { imageHosts = [] } = {}) {
  const warnings = [];
  const { slug, pagePath, filePath } = articlePaths(brief);
  const { iso, display } = articleDates(brief.published);
  const imageSource = await fetchImage(brief.image, imageHosts, warnings);

  const spec = {
    section: brief.section,
    slug,
    title: brief.title,
    topics: brief.topics,
    author: {
      name: brief.author.name,
      role: brief.author.role,
      path: brief.author.path || authorPath(brief.author.name),
    },
    publishedDisplay: display,
    publishedIso: iso,
    readTime: brief.readTime || estimateReadTime(brief.body),
    standfirst: brief.standfirst,
    image: imageSource,
    imageAlt: brief.image?.alt || '',
    body: brief.body,
  };

  const bytes = await toBuffer(articlePage(spec));
  return {
    pagePath, filePath, bytes, warnings, spec,
  };
}
