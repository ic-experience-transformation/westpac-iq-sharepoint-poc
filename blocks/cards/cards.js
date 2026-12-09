/**
 * cards: a grid of article teasers. Used for supporting stories beside the
 * hero, "latest articles" on listing pages and "related articles" on an article.
 *
 * One authored row per card, two cells:
 *
 *   cell 0 | picture (optional; secure articles have none on the real site)
 *   cell 1 | body, paragraphs in this order, each optional:
 *            topic        "#housing", text or link
 *            title        a link to the article
 *            meta         "December 9 2026 · 3 mins"
 *            summary      one or more paragraphs of teaser text (optional)
 *            authors      "Matthew Hassan, Justin Smirk" (rendered as "By ...")
 *            flag         the word "secure" on its own line marks a sign-in-only article
 *
 * The meta line is the first paragraph after the title when it contains a digit
 * (every date does); the authors line is the LAST one; anything between is
 * summary. The authors rule is positional, so a card with summary paragraphs
 * and no authors line shows its last summary paragraph as the byline. There is
 * no way to tell them apart: authors must write the authors line (a team name
 * will do) whenever they write a summary.
 *
 * Why a bare word for "secure": a da.live table has no per-row metadata and a
 * block variant would apply to every card, so the flag has to be a cell value.
 * The whole paragraph must be that one word, in any case ("secure", "SECURE").
 * A paragraph that is only the word "Secure" is therefore always the flag;
 * an author of that name has to be written with more than the bare word.
 *
 * Variants (block classes): supporting, latest, related. CSS only.
 * Canonical worked example: test/fixtures/home.html, blocks "cards supporting"
 * and "cards latest".
 */
import {
  escapeHtml, hrefOf, hydrate, imageHTML, pick, text,
} from '../../scripts/block-utils.js';
import { bylineHTML, chipHTML, metaHTML } from '../../scripts/article-utils.js';

const SECURE_FLAG = 'secure';

const isTopic = (p) => text(p).startsWith('#');
const isSecureFlag = (p) => text(p).toLowerCase() === SECURE_FLAG;

/**
 * Split a row into its image cell and body cell, keeping each cell's index so
 * the template can point `data-src` at the right one. Secure cards have no
 * image, so the body is "the cell without a picture", which may be cell 0.
 */
function splitCells(row) {
  const cells = [...row.children];
  const bodyIndex = Math.max(0, cells.findIndex((cell) => !cell.querySelector('picture, img')));
  const imageIndex = cells.findIndex((cell, index) => index !== bodyIndex);
  return {
    body: cells[bodyIndex],
    bodyIndex,
    imageCell: cells[imageIndex],
    imageIndex,
  };
}

/**
 * The title is the first linked paragraph that is not a #topic, or, when an
 * author linked nothing, the first paragraph that is not a #topic. Topics are
 * often links too, so the topic test runs first.
 */
function findTitle(paragraphs) {
  const notTopic = paragraphs.filter((p) => !isTopic(p));
  return notTopic.find((p) => p.querySelector('a')) ?? notTopic[0];
}

/** A meta line always carries a date, so it always contains a digit. */
const looksLikeMeta = (p) => /\d/.test(text(p));

/**
 * After topic and title are taken out, what is left in authored order is
 * meta (if the first paragraph looks like one), then optional summary
 * paragraphs, then authors. A single remaining paragraph is the authors line.
 */
function splitMetaSummaryAuthors(paragraphs) {
  const hasMeta = paragraphs.length > 0 && looksLikeMeta(paragraphs[0]);
  const metaEl = hasMeta ? paragraphs[0] : undefined;
  const rest = hasMeta ? paragraphs.slice(1) : paragraphs;
  const authorsEl = rest.length > 0 ? rest[rest.length - 1] : undefined;
  const summaryEls = rest.slice(0, -1);
  return { metaEl, summaryEls, authorsEl };
}

/** Read one authored row into a card object. */
function extractCard(row, index) {
  const {
    body, bodyIndex, imageCell, imageIndex,
  } = splitCells(row);
  const paragraphs = [...(body?.querySelectorAll('p, h2, h3, h4') ?? [])];

  const topicEl = paragraphs.find(isTopic);
  const titleEl = findTitle(paragraphs);
  const remaining = paragraphs
    .filter((p) => p !== topicEl && p !== titleEl && !isSecureFlag(p));
  const { metaEl, summaryEls, authorsEl } = splitMetaSummaryAuthors(remaining);

  return {
    index,
    bodyIndex,
    imageIndex,
    image: pick(imageCell, 'picture, img'),
    topic: text(topicEl),
    topicHref: hrefOf(topicEl),
    title: text(titleEl),
    href: hrefOf(titleEl),
    meta: text(metaEl),
    summary: summaryEls.map(text).filter(Boolean),
    authors: text(authorsEl),
    secure: paragraphs.some(isSecureFlag),
  };
}

export function extractData(block) {
  // An empty authored row (a stray table row) renders nothing rather than a blank card.
  const cards = [...block.children].map(extractCard).filter((card) => card.title || card.image);
  return { cards };
}

function renderCard(card) {
  const c = card;
  const title = c.href ? `<a href="${escapeHtml(c.href)}">${escapeHtml(c.title)}</a>` : escapeHtml(c.title);
  const chip = c.topic ? chipHTML(c.topic, c.topicHref, 'cards-topic') : '';
  const lock = c.secure ? '<span class="cards-lock" role="img" aria-label="Sign in to read"></span>' : '';

  // The chip sits over the image when there is one, otherwise it opens the body.
  const media = c.image
    ? `<div class="cards-card-image" data-src="${c.index}.${c.imageIndex}">${imageHTML(c.image)}${chip}${lock}</div>`
    : `<div class="cards-card-image cards-card-image-empty">${chip}${lock}</div>`;

  return `
    <li class="cards-card${c.secure ? ' cards-card-secure' : ''}" data-src="${c.index}">
      ${media}
      <div class="cards-card-body" data-src="${c.index}.${c.bodyIndex}">
        <h3 class="cards-title">${title}</h3>
        ${c.meta ? metaHTML(c.meta, 'cards-meta') : ''}
        ${c.summary.map((s) => `<p class="cards-summary">${escapeHtml(s)}</p>`).join('')}
        ${c.authors ? bylineHTML({ name: c.authors }, 'cards-authors') : ''}
      </div>
    </li>
  `;
}

export function renderHTML(data) {
  return `<ul class="cards-list">${data.cards.map(renderCard).join('')}</ul>`;
}

export default function decorate(block) {
  const data = extractData(block);
  const html = renderHTML(data);
  const rendered = hydrate(block, html); // moves UE instrumentation via data-src
  block.replaceChildren(rendered);
}
