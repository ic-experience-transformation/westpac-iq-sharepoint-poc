/**
 * Small pieces that several article blocks share: the red hashtag chip, the
 * "date · clock read-time" line, the author cell parser and the "By Author"
 * byline. Their styles live in styles/styles.css under .wiq-chip, .wiq-meta
 * and .wiq-byline, so cards, the hero and the article header cannot drift
 * apart.
 */
import {
  escapeHtml, hrefOf, pick, text,
} from './block-utils.js';

/**
 * A topic chip, as a link when the topic has one.
 * @param {string} topic e.g. "#housing"
 * @param {string} href topic page, may be empty
 * @param {string} extraClass block-specific hook class
 */
export function chipHTML(topic, href, extraClass = '') {
  const classes = `wiq-chip${extraClass ? ` ${extraClass}` : ''}`;
  if (href) return `<a class="${classes}" href="${escapeHtml(href)}">${escapeHtml(topic)}</a>`;
  return `<span class="${classes}">${escapeHtml(topic)}</span>`;
}

/**
 * Split an authored meta line into its date and reading time.
 * Authors write "December 9 2026 · 3 mins" (any of · | - as the divider);
 * a line with no divider is all date. Display only: the site shows dates as
 * written, so no datetime attribute is derived.
 * @param {string} meta
 * @returns {{ date: string, readTime: string }}
 */
export function splitMeta(meta) {
  const [date = '', readTime = ''] = meta.split(/\s+[·|-]\s+/);
  return { date: date.trim(), readTime: readTime.trim() };
}

/**
 * The meta line as the live site draws it: date, a dot, a clock, the read time.
 * @param {string|{date: string, readTime: string}} meta an authored line or split parts
 * @param {string} extraClass block-specific hook class
 */
export function metaHTML(meta, extraClass = '') {
  const parts = typeof meta === 'string' ? splitMeta(meta) : meta;
  const classes = `wiq-meta${extraClass ? ` ${extraClass}` : ''}`;
  const date = parts.date ? `<time>${escapeHtml(parts.date)}</time>` : '';
  const separator = parts.date && parts.readTime ? '<span class="wiq-meta-sep"></span>' : '';
  const readTime = parts.readTime
    ? `<span class="wiq-meta-readtime">${escapeHtml(parts.readTime)}</span>`
    : '';
  if (!date && !readTime) return '';
  return `<p class="${classes}">${date}${separator}${readTime}</p>`;
}

/**
 * Read an author cell: a headshot, a name and a role as separate paragraphs.
 * The name is the linked paragraph when a link exists; the role is the
 * remaining text. Used by hero-article and article-header, which author the
 * same cell shape.
 * @param {Element | undefined} cell
 * @returns {{ image: Element | undefined, name: string, href: string, role: string }}
 */
export function splitAuthorCell(cell) {
  const textEls = [...(cell?.querySelectorAll('p') ?? [])].filter((p) => !p.querySelector('picture, img'));
  const nameEl = textEls.find((p) => p.querySelector('a')) ?? textEls[0];
  const roleEl = textEls.find((p) => p !== nameEl);
  return {
    image: pick(cell, 'picture, img'),
    name: text(nameEl),
    href: hrefOf(nameEl),
    role: text(roleEl),
  };
}

/**
 * "By Matthew Hassan", the name in red and linked when an author page exists.
 * @param {{ name: string, href?: string }} author
 * @param {string} extraClass block-specific hook class
 */
export function bylineHTML(author, extraClass = '') {
  const classes = `wiq-byline${extraClass ? ` ${extraClass}` : ''}`;
  const name = author.href
    ? `<a href="${escapeHtml(author.href)}">${escapeHtml(author.name)}</a>`
    : `<span class="wiq-byline-names">${escapeHtml(author.name)}</span>`;
  return `<p class="${classes}">By ${name}</p>`;
}

/**
 * One article teaser card, shared by the `cards` block (authored rows) and the
 * `article-list` block (query index rows) so both render identically.
 *
 * @param {object} card
 * @param {string} card.title
 * @param {string} card.href
 * @param {string} [card.imageSrc]   picture URL; no picture gives the short chip strip
 * @param {string} [card.imageAlt]
 * @param {string} [card.topic]      "#housing"
 * @param {string} [card.topicHref]
 * @param {string} [card.meta]       "December 9 2026 · 3 mins"
 * @param {string[]} [card.summary]
 * @param {string} [card.authors]
 * @param {boolean} [card.secure]
 * @param {object} [locators]        data-src values for the Universal Editor: { card, image, body }
 */
export function cardHTML(card, locators = {}) {
  const c = card;
  const src = (key) => (locators[key] !== undefined ? ` data-src="${locators[key]}"` : '');
  const title = c.href ? `<a href="${escapeHtml(c.href)}">${escapeHtml(c.title)}</a>` : escapeHtml(c.title);
  const chip = c.topic ? chipHTML(c.topic, c.topicHref, 'cards-topic') : '';
  const lock = c.secure ? '<span class="cards-lock" role="img" aria-label="Sign in to read"></span>' : '';
  const picture = c.imageSrc
    ? `<img src="${escapeHtml(c.imageSrc)}" alt="${escapeHtml(c.imageAlt ?? '')}" loading="lazy">`
    : '';

  // The chip sits over the image when there is one, otherwise it opens the body.
  const media = picture
    ? `<div class="cards-card-image"${src('image')}>${picture}${chip}${lock}</div>`
    : `<div class="cards-card-image cards-card-image-empty">${chip}${lock}</div>`;

  return `
    <li class="cards-card${c.secure ? ' cards-card-secure' : ''}"${src('card')}>
      ${media}
      <div class="cards-card-body"${src('body')}>
        <h3 class="cards-title">${title}</h3>
        ${c.meta ? metaHTML(c.meta, 'cards-meta') : ''}
        ${(c.summary ?? []).map((s) => `<p class="cards-summary">${escapeHtml(s)}</p>`)
    .join('')}
        ${c.authors ? bylineHTML({ name: c.authors }, 'cards-authors') : ''}
      </div>
    </li>
  `;
}
