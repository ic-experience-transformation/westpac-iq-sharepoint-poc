/**
 * subscribe-cta: "Stay informed with Westpac IQ" banner with one button.
 *
 * Authored as one row, one cell containing:
 *   a heading          "Stay informed with Westpac IQ"
 *   paragraphs         supporting text
 *   a link             becomes the button; its text is the label
 *
 * Canonical worked example: test/fixtures/home.html, block "subscribe-cta".
 */
import {
  escapeHtml, hrefOf, hydrate, pick, text,
} from '../../scripts/block-utils.js';

export function extractData(block) {
  const cell = block.children[0]?.children[0] ?? block.children[0];
  const heading = pick(cell, 'h1, h2, h3, h4');
  const link = pick(cell, 'a');
  const body = [...(cell?.querySelectorAll('p') ?? [])].filter((p) => !p.contains(link));

  return {
    heading: text(heading),
    body: body.map(text).filter(Boolean),
    label: text(link),
    href: hrefOf(link),
  };
}

export function renderHTML(data) {
  const d = data;
  return `
    <div class="subscribe-cta-inner" data-src="0.0">
      <div class="subscribe-cta-text">
        ${d.heading ? `<h2 class="subscribe-cta-heading">${escapeHtml(d.heading)}</h2>` : ''}
        ${d.body.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
      </div>
      ${d.href ? `<a class="button primary subscribe-cta-button" href="${escapeHtml(d.href)}">${escapeHtml(d.label)}</a>` : ''}
    </div>
  `;
}

export default function decorate(block) {
  const data = extractData(block);
  const html = renderHTML(data);
  const rendered = hydrate(block, html); // moves UE instrumentation via data-src
  block.replaceChildren(rendered);
}
