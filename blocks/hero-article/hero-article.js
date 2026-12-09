/**
 * hero-article: the featured article at the top of the homepage and listing pages.
 *
 * Authored as one block with five rows, one field group per row. Rows are
 * positional so the same table works in the da.live doc editor, in Universal
 * Editor (fields map to these rows by CSS selector) and for an AI assistant
 * writing HTML. See docs/00-ask.md and the skill in .claude/skills.
 *
 *   row 0 | picture
 *   row 1 | topic, e.g. "#housing" (text or link)
 *   row 2 | title (heading or link) followed by summary paragraphs
 *   row 3 | author: picture, name (text or link), role
 *   row 4 | date  |  reading time       (two cells)
 *
 * Variant `banner` (listing pages): image left, text right, no card border.
 * Canonical worked example: test/fixtures/home.html, block "hero-article".
 */
import {
  escapeHtml, hrefOf, hydrate, imageHTML, pick, text,
} from '../../scripts/block-utils.js';
import {
  bylineHTML, chipHTML, metaHTML, splitAuthorCell,
} from '../../scripts/article-utils.js';

/**
 * The title is the first heading in the cell, or the first link when an author
 * skipped the heading style. Everything else in the cell is summary text.
 */
function splitTitleAndSummary(cell) {
  const titleEl = pick(cell, 'h1, h2, h3, h4') ?? pick(cell, 'a');
  const summaryEls = [...(cell?.children ?? [])]
    .filter((el) => el !== titleEl && !el.contains(titleEl));
  return { titleEl, summaryEls };
}

/**
 * Read the authored rows into a plain object. Every field tolerates absence,
 * and a row that does not look like what its position says (a topic without
 * a leading #, a title cell with no heading or link) renders nothing rather
 * than the wrong thing in the wrong place.
 */
export function extractData(block) {
  const [imageRow, topicRow, titleRow, authorRow, metaRow] = block.children;
  // Each row holds one cell; the cell is where the authored elements live.
  const { titleEl, summaryEls } = splitTitleAndSummary(titleRow?.firstElementChild);
  const topic = text(topicRow);

  return {
    image: pick(imageRow, 'picture, img'),
    topic: topic.startsWith('#') ? topic : '',
    topicHref: topic.startsWith('#') ? hrefOf(topicRow) : '',
    title: text(titleEl),
    href: hrefOf(titleEl),
    summary: summaryEls.map(text).filter(Boolean),
    author: splitAuthorCell(authorRow?.firstElementChild),
    date: text(metaRow?.children[0]),
    readTime: text(metaRow?.children[1]),
  };
}

/** The whole block as one template. `data-src` marks which authored row each part came from. */
export function renderHTML(data) {
  const d = data;
  const titleInner = escapeHtml(d.title);
  const title = d.href ? `<a href="${escapeHtml(d.href)}">${titleInner}</a>` : titleInner;

  return `
    <div class="hero-article-media" data-src="0">
      ${imageHTML(d.image, 'hero-article-image')}
      ${d.topic ? `<span class="hero-article-topic" data-src="1">${chipHTML(d.topic, d.topicHref)}</span>` : ''}
    </div>
    <div class="hero-article-body">
      ${d.title ? `<h2 class="hero-article-title" data-src="2">${title}</h2>` : ''}
      ${d.date || d.readTime ? `<div data-src="4">${metaHTML({ date: d.date, readTime: d.readTime }, 'hero-article-meta')}</div>` : ''}
      ${d.summary.map((s) => `<p class="hero-article-summary">${escapeHtml(s)}</p>`).join('')}
      ${d.author.name ? `
      <div class="hero-article-author" data-src="3">
        ${imageHTML(d.author.image, 'hero-article-author-image')}
        <div>
          ${bylineHTML(d.author, 'hero-article-author-name')}
          ${d.author.role ? `<p class="hero-article-author-role">${escapeHtml(d.author.role)}</p>` : ''}
        </div>
      </div>` : ''}
    </div>
  `;
}

export default function decorate(block) {
  const data = extractData(block);
  const html = renderHTML(data);
  const rendered = hydrate(block, html); // moves UE instrumentation via data-src
  block.replaceChildren(rendered);
}
