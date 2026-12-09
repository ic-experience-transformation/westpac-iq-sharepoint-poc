/**
 * Shared helpers for the block pipeline every block in this repo follows:
 *
 *   1. extractData(block)      read the authored DOM into a plain object
 *   2. renderHTML(data)        return the whole block as one template literal
 *   3. moveInstrumentation     carry Universal Editor attributes onto the new markup
 *   4. replace the block's children and bind any listeners
 *
 * Why a pipeline: the authored DOM differs by editor (da.live doc, Universal
 * Editor, AI via MCP) but the rendered HTML must not. Keeping "where is the
 * data" (step 1) apart from "what does it look like" (step 2) means a change
 * in authoring shape touches one function and the template stays readable.
 *
 * See docs/00-ask.md for the convention and docs/01-research.md for why
 * instrumentation matters on da.live.
 *
 * Each block's decorate() repeats the four steps verbatim on purpose: the
 * pipeline is the thing a reader should see first, so it is not abstracted.
 */

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escape authored text before interpolating it into a template literal.
 * Authors (and AI assistants) can type anything; without this a stray `<`
 * breaks the markup and a crafted string becomes an XSS finding.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/**
 * Attributes Universal Editor relies on to know which rendered element maps
 * to which authored field. Same prefixes Adobe's xwalk boilerplate copies.
 */
const INSTRUMENTATION_PREFIXES = ['data-aue-', 'data-richtext-'];

/**
 * Copy Universal Editor instrumentation attributes from one element to
 * another. A no-op on doc-authored pages, which carry none.
 * @param {Element} from the authored element
 * @param {Element} to the rendered element that now represents it
 */
export function moveInstrumentation(from, to) {
  if (!from || !to) return;
  [...from.attributes].forEach(({ name, value }) => {
    if (INSTRUMENTATION_PREFIXES.some((prefix) => name.startsWith(prefix))) {
      to.setAttribute(name, value);
      from.removeAttribute(name);
    }
  });
}

/**
 * Resolve a `data-src` locator to the authored element it names.
 * Locators are row and cell indexes into the block's table:
 *   "2"    -> third row
 *   "2.1"  -> second cell of the third row
 * @param {Element} block
 * @param {string} locator
 * @returns {Element | undefined}
 */
function resolveSource(block, locator) {
  const [rowIndex, cellIndex] = locator.split('.').map(Number);
  const row = block.children[rowIndex];
  const source = cellIndex === undefined ? row : row?.children[cellIndex];
  if (!source) {
    // A typo here silently loses Universal Editor editing for that field.
    // eslint-disable-next-line no-console
    console.warn(`block-utils: data-src="${locator}" matches no authored cell in`, block);
  }
  return source;
}

/**
 * Turn a rendered HTML string into real nodes and carry instrumentation across.
 *
 * Templates mark which authored row or cell each element stands for with a
 * `data-src` attribute, for example `<li data-src="${index}">`. This helper
 * moves the UE attributes from that source onto the element and then drops
 * the marker so it never reaches production markup.
 *
 * @param {Element} block the original authored block, still untouched
 * @param {string} html output of renderHTML
 * @returns {DocumentFragment} ready to replace the block's children
 */
export function hydrate(block, html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  const fragment = template.content;

  fragment.querySelectorAll('[data-src]').forEach((target) => {
    const source = resolveSource(block, target.dataset.src);
    moveInstrumentation(source, target);
    target.removeAttribute('data-src');
  });

  // The block element itself keeps its own instrumentation; it is not replaced.
  return fragment;
}

/**
 * Read the first element matching a selector inside a scope, or undefined.
 * Authors omit cells, so every lookup in extractData must tolerate absence.
 * @param {Element | undefined} scope
 * @param {string} selector
 * @returns {Element | undefined}
 */
export function pick(scope, selector) {
  return scope?.querySelector(selector) ?? undefined;
}

/**
 * The href of an element that is a link, or of the first link inside it.
 * Authors sometimes link the heading itself and sometimes a word within it.
 * @param {Element | undefined} el
 * @returns {string}
 */
export function hrefOf(el) {
  const link = el?.tagName === 'A' ? el : pick(el, 'a');
  return link?.getAttribute('href') ?? '';
}

/**
 * Trimmed text content of an element, or an empty string.
 * @param {Element | undefined} el
 * @returns {string}
 */
export function text(el) {
  return el?.textContent?.trim() ?? '';
}

/**
 * Build an `<img>` tag string for an authored picture, preserving alt text.
 * Returns an empty string when there is no image so templates can inline it.
 * @param {Element | undefined} picture the authored <picture> or <img>
 * @param {string} className
 * @returns {string}
 */
export function imageHTML(picture, className = '') {
  const img = picture?.tagName === 'IMG' ? picture : pick(picture, 'img');
  if (!img) return '';
  const cls = className ? ` class="${escapeHtml(className)}"` : '';
  return `<img${cls} src="${escapeHtml(img.getAttribute('src'))}" alt="${escapeHtml(img.getAttribute('alt'))}" loading="lazy">`;
}
