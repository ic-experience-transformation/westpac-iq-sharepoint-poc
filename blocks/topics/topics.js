/**
 * topics: the "Browse topics" row of red hashtag chips with a "Show more tags"
 * toggle, as on the foot of every westpaciq.com.au page.
 *
 * Authored as one block; every link anywhere in it is a topic. Authors may
 * write one link per row, several per cell, or a bulleted list: the block
 * reads them in document order.
 *
 *   <div class="topics">
 *     <div><div>
 *       <ul>
 *         <li><a href="/topic.aud">#aud</a></li>
 *         <li><a href="/topic.australia">#australia</a></li>
 *       </ul>
 *     </div></div>
 *   </div>
 *
 * The first VISIBLE_COUNT chips show; the rest sit behind the toggle. There is
 * no variant for the count: the live site always shows about two rows.
 * Canonical worked example: test/fixtures/home.html, block "topics".
 */
import { hydrate, text } from '../../scripts/block-utils.js';
import { chipHTML } from '../../scripts/article-utils.js';

const VISIBLE_COUNT = 18;

export function extractData(block) {
  const topics = [...block.querySelectorAll('a')].map((link) => ({
    label: text(link),
    href: link.getAttribute('href') ?? '',
  })).filter((topic) => topic.label);
  return { topics };
}

export function renderHTML(data) {
  const chips = data.topics.map((topic, index) => {
    const hidden = index >= VISIBLE_COUNT ? ' hidden' : '';
    return `<li class="topics-item"${hidden}>${chipHTML(topic.label, topic.href, 'topics-chip')}</li>`;
  }).join('');
  const toggle = data.topics.length > VISIBLE_COUNT
    ? '<button type="button" class="topics-toggle" aria-expanded="false" aria-controls="topics-overflow">Show more tags</button>'
    : '';
  // An empty block has no row 0 to point the locator at.
  const locator = data.topics.length ? ' data-src="0"' : '';
  return `<ul class="topics-list" id="topics-overflow"${locator}>${chips}</ul>${toggle}`;
}

/**
 * The toggle shows or hides the chips past VISIBLE_COUNT and flips its own
 * label. On expand, focus moves to the first revealed chip: the chips sit
 * before the button in the tab order, so a keyboard user would otherwise have
 * to tab backwards to reach them.
 */
function bindToggle(block) {
  const toggle = block.querySelector('.topics-toggle');
  if (!toggle) return;
  const overflowItems = [...block.querySelectorAll('.topics-item')].slice(VISIBLE_COUNT);

  toggle.addEventListener('click', () => {
    const expand = toggle.getAttribute('aria-expanded') !== 'true';
    overflowItems.forEach((item) => {
      // eslint-disable-next-line no-param-reassign
      item.hidden = !expand;
    });
    toggle.setAttribute('aria-expanded', String(expand));
    toggle.textContent = expand ? 'Show fewer tags' : 'Show more tags';
    if (expand) overflowItems[0]?.querySelector('a, span')?.focus();
  });
}

export default function decorate(block) {
  const data = extractData(block);
  const html = renderHTML(data);
  const rendered = hydrate(block, html); // moves UE instrumentation via data-src
  block.replaceChildren(rendered);
  bindToggle(block);
}
