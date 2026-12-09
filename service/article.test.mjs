/**
 * The pure parts of article.mjs: derived values and the brief schema.
 * Run with `npm test` (node --test) from service/.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  articleBriefSchema, articleDates, estimateReadTime, slugify,
} from './article.mjs';

const validBrief = {
  title: 'Review of RBNZ December 2026 Monetary Policy Statement',
  section: 'economics',
  topics: ['rbnz', 'interestrates'],
  standfirst: 'The RBNZ hiked the OCR to 3% as expected and revised up its forecasts.',
  author: { name: 'Kelly Eckhold', role: 'Chief Economist, Westpac New Zealand' },
  body: [
    'First paragraph.',
    { heading: 'Outlook' },
    { bullets: [{ lead: 'Decision:', rest: 'OCR raised 25bps to 3.00%.' }, 'A plain bullet.'] },
  ],
};

test('slugify: lowercase kebab-case, punctuation dropped, accents folded', () => {
  assert.equal(slugify('Review of RBNZ December 2026'), 'review-of-rbnz-december-2026');
  assert.equal(slugify('  Prices: up 0.8%, again!  '), 'prices-up-08-again');
  assert.equal(slugify('Café économique'), 'cafe-economique');
  assert.equal(slugify('!!!'), '', 'a title with no letters or digits gives no slug');
});

test('estimateReadTime: 200 words a minute, at least one minute, singular for one', () => {
  assert.equal(estimateReadTime(['short']), '1 min');
  const paragraph = Array(200).fill('word').join(' ');
  assert.equal(estimateReadTime([paragraph, paragraph, paragraph]), '3 mins');
  assert.equal(estimateReadTime([{ heading: paragraph }, { bullets: [{ lead: 'a', rest: paragraph }] }]), '2 mins');
});

test('articleDates: a given date keeps its day; the display carries Sydney time', () => {
  const now = new Date('2026-12-09T13:05:00Z'); // 00:05 on 10 December in Sydney (AEDT)
  const given = articleDates('2026-12-01', now);
  assert.deepEqual([given.iso, given.yyyy, given.mm], ['2026-12-01', '2026', '12']);
  assert.equal(given.display, '00:05 December 01 2026');
});

test('articleDates: no date means today in Sydney, not UTC', () => {
  const now = new Date('2026-12-09T13:05:00Z');
  assert.equal(articleDates(undefined, now).iso, '2026-12-10');
});

test('brief schema: a valid brief parses and gets its defaults', () => {
  const parsed = articleBriefSchema.parse(validBrief);
  assert.equal(parsed.overwrite, false);
  assert.equal(parsed.author.role, 'Chief Economist, Westpac New Zealand');
  assert.equal(articleBriefSchema.parse({ ...validBrief, author: { name: 'A B' } }).author.role, '');
});

test('brief schema: published must be a real calendar date', () => {
  assert.ok(articleBriefSchema.safeParse({ ...validBrief, published: '2026-12-09' }).success);
  for (const bad of ['2026-02-30', '2026-12-09T10:00:00Z', '09/12/2026', '2026-12-09 extra']) {
    const result = articleBriefSchema.safeParse({ ...validBrief, published: bad });
    assert.equal(result.success, false, `${bad} should be rejected`);
    assert.equal(result.error.issues[0].path.join('.'), 'published');
  }
});

test('brief schema: a body item mixing heading and bullets is rejected, naming the stray key', () => {
  const result = articleBriefSchema.safeParse({
    ...validBrief,
    body: [...validBrief.body, { heading: 'Both', bullets: ['x'] }],
  });
  assert.equal(result.success, false);
  const issue = result.error.issues[0];
  assert.deepEqual(issue.path, ['body', 3]);
  assert.match(issue.message, /bullets/);
});

test('brief schema: a body item of an unknown shape gets the readable union message', () => {
  const result = articleBriefSchema.safeParse({ ...validBrief, body: [42] });
  assert.equal(result.success, false);
  assert.equal(result.error.issues[0].message, 'a body item is a string, {heading}, or {bullets}');
});

test('brief schema: topics outside the site list are rejected', () => {
  const result = articleBriefSchema.safeParse({ ...validBrief, topics: ['rbnz', 'bonds'] });
  assert.equal(result.success, false);
  assert.deepEqual(result.error.issues[0].path, ['topics', 1]);
});

test('brief schema: images must be https', () => {
  assert.equal(articleBriefSchema.safeParse({ ...validBrief, image: { url: 'http://x.test/a.jpg' } }).success, false);
  assert.ok(articleBriefSchema.safeParse({ ...validBrief, image: { url: 'https://x.test/a.jpg' } }).success);
});
