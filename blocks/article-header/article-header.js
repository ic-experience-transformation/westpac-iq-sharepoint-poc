/**
 * article-header: the top of an article page, as on westpaciq.com.au.
 * Breadcrumb, headline, topic chips, author strip, time and date with a
 * share link, standfirst, then the feature image.
 *
 * Authored as one block with six positional rows, mirroring hero-article so
 * an assistant that knows one knows the other:
 *
 *   row 0 | topics: one or more "#topic" links
 *   row 1 | title: an h1 (or plain text)
 *   row 2 | author: picture, name (text or link), role
 *   row 3 | published: "15:27 December 01 2026"
 *   row 4 | standfirst: one or more paragraphs
 *   row 5 | picture (the feature image)
 *
 * The breadcrumb's section comes from the page's `section` metadata
 * ("economics" -> "Economics"); without it only "Westpac IQ" shows.
 * Canonical worked example: test/fixtures/article.html.
 */
import { getMetadata } from '../../scripts/aem.js';
import {
  escapeHtml, hydrate, imageHTML, pick, text,
} from '../../scripts/block-utils.js';
import { bylineHTML, chipHTML, splitAuthorCell } from '../../scripts/article-utils.js';

/*
 * The site has exactly three sections and their slug is their URL path, so the
 * breadcrumb can be built from the `section` metadata alone. When a query
 * index exists, the labels belong there, not here.
 */
const SECTION_LABELS = {
  economics: 'Economics',
  markets: 'Markets',
  'thought-leadership': 'Thought leadership',
};

export function extractData(block) {
  const [topicsRow, titleRow, authorRow, publishedRow, standfirstRow, imageRow] = block.children;
  const section = getMetadata('section').toLowerCase();

  return {
    section,
    sectionLabel: SECTION_LABELS[section] ?? '',
    topics: [...(topicsRow?.querySelectorAll('a') ?? [])]
      .map((link) => ({ label: text(link), href: link.getAttribute('href') ?? '' })),
    title: text(pick(titleRow, 'h1, h2, h3') ?? titleRow),
    author: splitAuthorCell(authorRow?.firstElementChild),
    published: text(publishedRow),
    standfirst: [...(standfirstRow?.querySelectorAll('p') ?? [])].map(text).filter(Boolean),
    image: pick(imageRow, 'picture, img'),
  };
}

export function renderHTML(data) {
  const d = data;
  const crumbs = [
    '<a href="/">Westpac IQ</a>',
    d.sectionLabel ? `<a href="/${escapeHtml(d.section)}">${escapeHtml(d.sectionLabel)}</a>` : '',
    `<span aria-current="page">${escapeHtml(d.title)}</span>`,
  ].filter(Boolean).map((crumb) => `<li>${crumb}</li>`).join('');

  return `
    <nav class="article-header-breadcrumb" aria-label="Breadcrumb"><ol>${crumbs}</ol></nav>
    <h1 class="article-header-title" data-src="1">${escapeHtml(d.title)}</h1>
    ${d.topics.length ? `<p class="article-header-topics" data-src="0">${d.topics.map((t) => chipHTML(t.label, t.href)).join('')}</p>` : ''}
    ${d.author.name ? `
    <div class="article-header-author" data-src="2">
      ${imageHTML(d.author.image, 'article-header-author-image')}
      <div>
        ${bylineHTML(d.author)}
        ${d.author.role ? `<p class="article-header-author-role">${escapeHtml(d.author.role)}</p>` : ''}
      </div>
    </div>` : ''}
    <div class="article-header-published">
      <time data-src="3">${escapeHtml(d.published)}</time>
      <button type="button" class="article-header-share" aria-live="polite">Share</button>
    </div>
    ${d.standfirst.length ? `<div class="article-header-standfirst" data-src="4">${d.standfirst.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</div>` : ''}
    ${d.image ? `<div class="article-header-media" data-src="5">${imageHTML(d.image, 'article-header-image')}</div>` : ''}
  `;
}

/** Share opens the native share sheet where there is one, otherwise copies the page URL. */
function bindShare(block) {
  const button = block.querySelector('.article-header-share');
  if (!button) return;
  button.addEventListener('click', async () => {
    const shareData = { title: document.title, url: window.location.href };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // the user closed the sheet; fall through to copying
      }
    }
    try {
      await navigator.clipboard.writeText(shareData.url);
      button.textContent = 'Link copied';
    } catch {
      // clipboard unavailable (for example an insecure context)
      button.textContent = 'Copy failed';
    }
    setTimeout(() => { button.textContent = 'Share'; }, 2000);
  });
}

export default function decorate(block) {
  const data = extractData(block);
  const html = renderHTML(data);
  const rendered = hydrate(block, html); // moves UE instrumentation via data-src
  block.replaceChildren(rendered);
  bindShare(block);
}
