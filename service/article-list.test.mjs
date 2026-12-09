/**
 * selectRows from blocks/article-list is pure, so it is tested here against the
 * fixture index. The block's module imports scripts/aem.js, which touches
 * `window` and `document` when loaded, so a minimal stand-in for both is put
 * in place before the import; nothing in selectRows uses them.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = {
  location: { search: '', pathname: '/', href: 'http://localhost/' },
  origin: 'http://localhost',
  hlx: {},
  addEventListener() {},
  performance: { now: () => 0, timeOrigin: 0 },
};
globalThis.document = { currentScript: null, querySelector: () => null, addEventListener() {} };

const { selectRows } = await import('../blocks/article-list/article-list.js');
const { data: rows } = JSON.parse(readFileSync(new URL('../test/fixtures/query-index.json', import.meta.url), 'utf8'));

const defaults = {
  section: '', topic: '', limit: 3, skip: 0, excludeCurrent: false,
};
const paths = (selected) => selected.map((row) => row.path);

test('newest first, limited', () => {
  assert.deepEqual(paths(selectRows(rows, defaults, '/')), [
    '/economics/2026/12/rbnz-december-mps-review',
    '/markets/2026/12/market-reactions-rbnz',
    '/thought-leadership/2026/12/cyber-safety-holiday-season',
  ]);
});

test('section and topic filters, case-insensitive', () => {
  assert.deepEqual(paths(selectRows(rows, { ...defaults, section: 'economics' }, '/')), [
    '/economics/2026/12/rbnz-december-mps-review',
    '/economics/2026/12/aus-cotality-dwelling-prices-november-2026',
  ]);
  assert.deepEqual(paths(selectRows(rows, { ...defaults, topic: 'rbnz' }, '/')), [
    '/economics/2026/12/rbnz-december-mps-review',
    '/markets/2026/12/market-reactions-rbnz',
  ]);
});

test('skip leaves out the newest; exclude current drops the page the block is on', () => {
  assert.deepEqual(paths(selectRows(rows, { ...defaults, skip: 3 }, '/')), [
    '/economics/2026/12/aus-cotality-dwelling-prices-november-2026',
  ]);
  const current = '/economics/2026/12/rbnz-december-mps-review';
  const related = selectRows(rows, { ...defaults, topic: 'rbnz', excludeCurrent: true }, current);
  assert.deepEqual(paths(related), ['/markets/2026/12/market-reactions-rbnz']);
});
