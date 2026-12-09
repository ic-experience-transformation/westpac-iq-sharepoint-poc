/**
 * article-list: article teaser cards read from the site's query index, so a
 * newly published article appears on the home and section pages without
 * anyone editing those pages. Renders the same cards as the `cards` block.
 *
 * Authored as a key / value table; every row is optional:
 *
 *   section  | economics            only articles whose Section metadata matches
 *   topic    | housing              only articles whose Topics metadata includes it
 *   limit    | 3                    how many cards (default 3)
 *   skip     | 1                    leave out the N newest (the hero shows the newest)
 *   exclude  | current              leave out the page the block is on (related articles)
 *   index    | /query-index.json    another index to read (default /query-index.json)
 *
 * Index columns it reads (written by each article's Metadata table and the
 * index definition in the site config, kept in content/query.yaml): path, title,
 * description, image, author, published (ISO date), readTime, section, topics, secure.
 *
 * Variants (block classes): supporting, latest, related. CSS lives in cards.css,
 * which this block loads, since the markup is the cards markup.
 * Canonical worked example: test/fixtures/home.html, block "article-list".
 */
import { readBlockConfig, loadCSS } from '../../scripts/aem.js';
import { hydrate } from '../../scripts/block-utils.js';
import { cardHTML } from '../../scripts/article-utils.js';

const DEFAULT_INDEX = '/query-index.json';
const DEFAULT_LIMIT = 3;
// Also in service/article.mjs: this file is served to the browser and cannot
// import from service/, so the two copies are deliberate.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-12-01" -> "December 01 2026", as the live site writes dates. Other text passes through. */
function displayDate(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate ?? '');
  if (!match) return isoDate ?? '';
  const [, year, month, day] = match;
  return `${MONTHS[Number(month) - 1]} ${day} ${year}`;
}

/** The first topic of "housing, rba" as the card's chip, as a link to its topic page. */
function firstTopic(topics) {
  const topic = (topics ?? '').split(',').map((t) => t.trim()).filter(Boolean)[0];
  return topic ? { topic: `#${topic}`, topicHref: `/topic.${topic}` } : {};
}

/** An index row in the shape cardHTML expects. */
function toCard(row) {
  const meta = [displayDate(row.published), row.readTime].filter(Boolean).join(' · ');
  return {
    title: row.title ?? '',
    href: row.path ?? '',
    imageSrc: row.image ?? '',
    imageAlt: '',
    ...firstTopic(row.topics),
    meta,
    summary: row.description ? [row.description] : [],
    authors: row.author ?? '',
    secure: String(row.secure).toLowerCase() === 'true',
  };
}

export function extractData(block) {
  const config = readBlockConfig(block);
  return {
    section: (config.section ?? '').toLowerCase(),
    topic: (config.topic ?? '').toLowerCase().replace(/^#/, ''),
    limit: Number(config.limit) || DEFAULT_LIMIT,
    skip: Number(config.skip) || 0,
    excludeCurrent: String(config.exclude ?? '').toLowerCase() === 'current',
    index: config.index || DEFAULT_INDEX,
  };
}

/**
 * Newest first, then the authored filters. Rows with no published date sort
 * last so a half-filled article never jumps the queue.
 */
export function selectRows(rows, options, currentPath = window.location.pathname) {
  const hasTopic = (row) => (row.topics ?? '').toLowerCase().split(',').map((t) => t.trim()).includes(options.topic);
  return rows
    .filter((row) => !options.section || (row.section ?? '').toLowerCase() === options.section)
    .filter((row) => !options.topic || hasTopic(row))
    .filter((row) => !options.excludeCurrent || row.path !== currentPath)
    .sort((a, b) => (b.published ?? '').localeCompare(a.published ?? ''))
    .slice(options.skip, options.skip + options.limit);
}

export function renderHTML(rows) {
  if (!rows.length) return '<p class="article-list-empty">No articles yet.</p>';
  return `<ul class="cards-list">${rows.map((row) => cardHTML(toCard(row))).join('')}</ul>`;
}

async function fetchIndex(indexPath) {
  const response = await fetch(indexPath);
  if (!response.ok) throw new Error(`article-list: ${indexPath} returned ${response.status}`);
  const json = await response.json();
  return json.data ?? [];
}

export default async function decorate(block) {
  const options = extractData(block);
  // The markup is the cards markup, so it borrows the cards stylesheet.
  await loadCSS(`${window.hlx.codeBasePath}/blocks/cards/cards.css`);
  block.classList.add('cards');

  let rows = [];
  try {
    const index = await fetchIndex(options.index);
    rows = selectRows(index, options);
    // A topic with no other articles yet falls back to the newest overall, so a
    // "related" block on a fresh site is never empty.
    if (!rows.length && options.topic) rows = selectRows(index, { ...options, topic: '' });
  } catch (error) {
    // No index yet (a fresh site) renders the empty state rather than breaking the page.
    // eslint-disable-next-line no-console
    console.warn(error.message);
  }
  // No data-src locators here: index rows are not authored cells.
  const rendered = hydrate(block, renderHTML(rows));
  block.replaceChildren(rendered);
}
