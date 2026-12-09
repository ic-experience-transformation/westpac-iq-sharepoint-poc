/**
 * Builds the Word documents that author the Westpac IQ POC pages in SharePoint.
 *
 *   node content/build-docs.mjs
 *
 * Output lands in content/out/ mirroring the SharePoint folder layout under
 * `website/`: nav.docx, footer.docx, index.docx and one article. Each document
 * follows the block shapes documented in blocks/<name>/<name>.js and shown in
 * test/fixtures/*.html; a change there should be mirrored here.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Packer } from 'docx';
import {
  block, bullets, document, em, heading, image, link, metadata, numbered, para,
  sectionBreak, sectionMetadata, strong, text,
} from './lib/word.mjs';

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');

/** A hero-article block: picture, topic, title + summary, author, date | read time. */
function heroArticle({
  picture, topic, topicHref, title, href, summary, author, date, readTime,
}) {
  return block('Hero Article', [
    image(picture, 505, 284),
    link(topic, topicHref),
    [[heading(2, link(title, href)), para(summary)]],
    [[para(image('author.jpg', 48, 48)), para(link(author.name, author.href)), para(author.role)]],
    [date, readTime],
  ]);
}

/** One cards row: optional picture cell, then the body paragraphs in order. */
function card({
  picture, topic, topicHref, title, href, meta, summary, authors, secure,
}) {
  const body = [
    para(topicHref ? link(topic, topicHref) : topic),
    para(link(title, href)),
    para(meta),
    ...(summary ? [para(summary)] : []),
    para(authors),
    ...(secure ? [para('secure')] : []),
  ];
  return picture ? [para(image(picture, 300, 169)), body] : [body];
}

const subscribeCta = () => block('Subscribe CTA', [
  [[heading(2, 'Stay informed with Westpac IQ'), para('Get the latest reports straight to your inbox.'), para(link('Subscribe', '/subscribe'))]],
]);

const TOPICS = ['aud', 'australia', 'interestrates', 'nzd', 'usd', 'newzealand', 'rates', 'credit',
  'yieldcurve', 'acgb', 'semigovernment', 'inflation', 'rba', 'basis', 'commodities', 'fx', 'ustreasury',
  'abs', 'jpy', 'rbnz', 'housing', 'esg', 'sustainablefinance', 'payments'];

const topics = () => [
  heading(2, 'Browse topics'),
  block('Topics', [[bullets(TOPICS.map((t) => link(`#${t}`, `/topic.${t}`)))]]),
];

/**
 * An article-list block: cards read from the query index at render time, so
 * these sections update themselves when an article is published.
 * `options` are the block's key/value rows (section, topic, limit, skip, exclude).
 */
const articleList = (variant, options) => block(
  `Article List (${variant})`,
  Object.entries(options).map(([key, value]) => [key, String(value)]),
);

/** A section listing page: title, then every article of the section from the index. */
const listingPage = (section, title, description) => document([
  heading(1, title),
  para(description),
  sectionMetadata({ style: 'light' }),
  sectionBreak(),
  heading(2, 'Latest articles'),
  articleList('latest', { section, limit: 9 }),
  sectionMetadata({ style: 'well' }),
  sectionBreak(),
  subscribeCta(),
  sectionBreak(),
  topics(),
  sectionBreak(),
  metadata({ Title: `${title} | Westpac IQ`, Description: description }),
]);

// nav: brand, section links, tools, utility strip
const nav = document([
  para(link(':westpac-w:IQ', '/')),
  sectionBreak(),
  bullets([
    link('Economics', '/economics'),
    link('Markets', '/markets'),
    link('Thought leadership', '/thought-leadership'),
    link('About us', '/about-us'),
  ]),
  sectionBreak(),
  para(em('Sign in', '/sign-in')),
  para(strong('Subscribe', '/subscribe')),
  para(link(':search: Search', '/search')),
  sectionBreak(),
  para(link('Westpac home', 'https://www.westpac.com.au/')),
]);

// footer: link columns, social row, legal
const footer = document([
  block('Columns', [[
    bullets([link('About us', '/about-us'), link('Authors', '/authors')]),
    bullets([link('Privacy', '/privacy'), link('Security', '/security')]),
    bullets([link('Contact us', 'mailto:westpaciq@westpac.com.au')]),
  ]]),
  sectionBreak(),
  para(link(':linkedin:', 'https://www.linkedin.com/showcase/westpac-iq/')),
  para(link(':westpac-w:', 'https://www.westpac.com.au/')),
  sectionMetadata({ style: 'footer-social' }),
  sectionBreak(),
  para('© 2026 Westpac Institutional Bank is a division of Westpac Banking Corporation ABN 33 007 457 141 AFSL and Australian credit licence 233714'),
  para(text('Terms and conditions', { bold: true })),
  numbered([
    'Westpac IQ is a service provided by Westpac Banking Corporation here referred to as "Westpac".',
    'Your access to this service is subject to these terms and conditions, notices, disclaimers and any other statements contained on this website.',
    'You agree that any view or opinions expressed in the articles or podcasts contained in Westpac IQ are the author\'s own and may not necessarily reflect the view or opinions of Westpac.',
    'You agree that any commentary contained in Westpac IQ is not intended as personal advice and should not be relied upon as such by you.',
    'Westpac IQ may contain information in relation to certain financial products. Westpac makes no recommendation to buy, hold or sell these financial products, nor does it make any representations or warranties regarding the financial products.',
  ]),
  sectionMetadata({ style: 'footer-legal' }),
]);

const ARTICLE_PATH = '/economics/2026/12/aus-cotality-dwelling-prices-november-2026';

// home page
const home = document([
  heroArticle({
    picture: 'hero.jpg',
    topic: '#housing',
    topicHref: '/topic.housing',
    title: 'Dwelling prices rise 0.8% in November as rate cut hopes build',
    href: ARTICLE_PATH,
    summary: 'National dwelling values posted their strongest monthly gain since early 2025, led by Brisbane and Perth, while Sydney and Melbourne edged higher.',
    author: { name: 'Matthew Hassan', href: '/authors/matthew-hassan', role: 'Head of Australian Macro-Forecasting' },
    date: 'December 09 2026',
    readTime: '5 mins',
  }),
  block('Cards (supporting)', [
    card({
      picture: 'c1.jpg', topic: '#cybersecurity', topicHref: '/topic.cybersecurity', title: 'How to manage cyber safety this holiday season', href: '/thought-leadership/2026/12/cyber-safety-holiday-season', meta: 'December 07 2026 · 4 mins', authors: 'Westpac Institutional Bank',
    }),
    card({
      topic: '#bonds', title: 'NZGB Tender Preview', href: '/markets/2026/12/nzgb-tender-preview', meta: 'December 09 2026 · 3 mins', authors: 'Imre Speizer', secure: true,
    }),
  ]),
  sectionMetadata({ style: 'lead' }),
  sectionBreak(),

  heading(2, 'Economics'),
  para(link('Show more articles', '/economics')),
  block('Cards (latest)', [
    card({
      picture: 'l1.jpg', topic: '#rbnz', topicHref: '/topic.rbnz', title: 'Review of RBNZ December 2026 Monetary Policy Statement', href: '/economics/2026/12/rbnz-december-mps-review', meta: 'December 9 2026 · 3 mins', summary: 'The RBNZ hiked the OCR to 3% as expected and revised up their forecasts of the OCR. Further hikes are seen as likely beginning in the first quarter of 2027.', authors: 'Kelly Eckhold',
    }),
    card({
      picture: 'l2.jpg', topic: '#australianagriculture', topicHref: '/topic.australianagriculture', title: 'Farm sector softer in Q3, but the outlook has been lifted', href: '/economics/2026/12/farm-sector-q3', meta: 'December 9 2026 · 3 mins', summary: 'A short video from Westpac\'s Economics team discussing the latest release of the Quarterly Agriculture report.', authors: 'Sian Fenner',
    }),
    card({
      picture: 'l3.jpg', topic: '#rbnz', topicHref: '/topic.rbnz', title: 'First Impressions: RBNZ December 2026 Monetary Policy Statement', href: '/economics/2026/12/rbnz-first-impressions', meta: 'December 9 2026 · 3 mins', summary: 'The RBNZ hiked the OCR 25bps to 3.00% in December as expected. The accompanying statement was moderately hawkish.', authors: 'Kelly Eckhold & Westpac New Zealand Economics',
    }),
  ]),
  sectionMetadata({ style: 'well' }),
  sectionBreak(),

  heading(2, 'Markets'),
  para(link('Show more articles', '/markets')),
  block('Cards (latest)', [
    card({
      picture: 'm1.jpg', topic: '#antipodeandaily', topicHref: '/topic.antipodeandaily', title: 'Westpac Strategy Antipodean Daily Wrap', href: '/markets/2026/12/antipodean-daily-wrap', meta: 'December 9 2026 · 5 mins', summary: 'Flatter curves as RBNZ hikes, market waits for FOMC.', authors: 'Martin Whetton', secure: true,
    }),
    card({
      topic: '#bonds', topicHref: '/topic.bonds', title: 'Market Reactions to RBNZ', href: '/markets/2026/12/market-reactions-rbnz', meta: 'December 9 2026 · 2 mins', summary: 'A review of the markets reactions to today\'s RBNZ decision.', authors: 'Imre Speizer', secure: true,
    }),
    card({
      picture: 'm3.jpg', topic: '#morningreport', topicHref: '/topic.morningreport', title: 'AUD Rates Morning Chartpacks - 09 December 2026', href: '/markets/2026/12/aud-rates-chartpacks', meta: 'December 9 2026 · 10 mins', authors: 'Luka Belobrajdic',
    }),
  ]),
  sectionMetadata({ style: 'well' }),
  sectionBreak(),

  // Driven by the query index: anything published under the three sections shows up here.
  heading(2, 'Latest articles'),
  para(link('Search for more articles', '/search')),
  articleList('latest', { limit: 3 }),
  sectionMetadata({ style: 'well' }),
  sectionBreak(),

  subscribeCta(),
  sectionBreak(),

  topics(),
  sectionBreak(),

  metadata({
    Title: 'Westpac IQ',
    Description: 'Economic and market insights from Westpac, published from SharePoint.',
  }),
]);

const economics = listingPage('economics', 'Economics', 'Analysis of the Australian and New Zealand economies, monetary policy, housing and more from Westpac Economics.');
const markets = listingPage('markets', 'Markets', 'Rates, currencies, credit and commodities from Westpac Strategy.');
const thoughtLeadership = listingPage('thought-leadership', 'Thought leadership', 'Insights on the themes shaping business and finance.');

/**
 * An article page from a plain spec, so new articles are one object each.
 * `body` is a list of paragraphs: strings, or { heading }, or { bullets: [...] }.
 */
function articlePage(spec) {
  const body = spec.body.map((item) => {
    if (typeof item === 'string') return para(item);
    if (item.heading) return heading(2, item.heading);
    if (item.bullets) return bullets(item.bullets.map((b) => (b.lead ? [text(`${b.lead} `, { bold: true }), b.rest] : b)));
    return para('');
  });
  const related = spec.related ?? [];
  return document([
    block('Article Header', [
      [[para(...spec.topics.flatMap((t, i) => (i ? [' ', link(`#${t}`, `/topic.${t}`)] : [link(`#${t}`, `/topic.${t}`)])))]],
      [[heading(1, spec.title)]],
      [[para(image('author.jpg', 48, 48)), para(link(spec.author.name, spec.author.path)), para(spec.author.role)]],
      spec.publishedDisplay,
      [[para(spec.standfirst)]],
      image(spec.image, 505, 284),
    ]),
    sectionBreak(),
    ...body,
    sectionBreak(),
    subscribeCta(),
    sectionBreak(),
    heading(2, 'Related articles'),
    related.length
      ? block('Cards (related)', related.map(card))
      : articleList('related', { topic: spec.topics[0], exclude: 'current', limit: 3 }),
    sectionMetadata({ style: 'related' }),
    sectionBreak(),
    topics(),
    sectionBreak(),
    heading(2, 'Disclaimer'),
    para('©2026 Westpac Banking Corporation ABN 33 007 457 141 (including where acting under any of its Westpac, St George, Bank of Melbourne or BankSA brands, collectively, "Westpac"). References to the "Westpac Group" are to Westpac and its subsidiaries and includes the directors, employees and representatives of Westpac and its subsidiaries.'),
    heading(3, 'Things you should know'),
    para('We respect your privacy. You can view our privacy policy here. Each time someone visits our site, data is captured so that we can accurately evaluate the quality of our content and make improvements for you.'),
    para('This information has been prepared by Westpac and is intended for information purposes only. It is not intended to constitute any recommendation or financial advice and investment decisions should not be based on it. This information does not constitute an offer, or an inducement to subscribe for, purchase or sell any financial instrument or to enter into a legally binding contract.'),
    sectionMetadata({ style: 'disclaimer' }),
    sectionBreak(),
    // These rows feed the page head and the query index; article-list reads them back as columns.
    metadata({
      Title: spec.title,
      Description: spec.standfirst,
      Template: 'article',
      Section: spec.section,
      Author: spec.author.name,
      'Author Role': spec.author.role,
      Published: spec.publishedIso,
      'Read Time': spec.readTime,
      Topics: spec.topics.join(', '),
      Secure: 'false',
    }),
  ]);
}

const dwellingPrices = articlePage({
  section: 'economics',
  slug: 'aus-cotality-dwelling-prices-november-2026',
  title: 'Australian dwelling prices: Sharp acceleration in Brisbane and Perth price falls',
  topics: ['housing', 'australia'],
  author: { name: 'Matthew Hassan', path: '/authors/matthew-hassan', role: 'Head of Australian Macro-Forecasting, Westpac' },
  publishedDisplay: '15:27 December 01 2026',
  publishedIso: '2026-12-01',
  readTime: '5 mins',
  standfirst: 'November Cotality home value index: –1.7%mth; –5.8%yr',
  image: 'article.jpg',
  body: [
    'The Cotality home value index, covering all capitals of Australia, fell 1.7% in November following (downwardly revised) 1.4% and 1.5% declines in October and September. Annual growth dropped to –5.8%yr with prices now down 8.5% from their peak in March.',
    'Across the major cities, Brisbane and Perth again led the declines with eye-catching monthly falls of 3% and 3.5% respectively. Both cities entered the decline later in the piece: these markets have now seen prices decline just over 13% from mid-year peaks, slightly outpacing the Sydney correction. Melbourne and Adelaide continue to track milder declines.',
    { heading: 'Policy' },
    'Preliminary estimates show the number of sales, in rolling 3mth terms, down 7.8%qtr and 28.5%yr.',
    { bullets: [
      { lead: 'Prices:', rest: 'national index –1.7%mth, –5.8%yr.' },
      { lead: 'Turnover:', rest: 'sales volumes down 28.5%yr on a rolling three-month basis.' },
      { lead: 'Outlook:', rest: 'the pace of decline is expected to moderate through the first half of 2027.' },
    ] },
  ],
  related: [
    { picture: 'r1.jpg', topic: '#housing', topicHref: '/topic.housing', title: 'Housing sentiment sinks but buying intentions positive', href: '/economics/2026/11/housing-sentiment-november', meta: 'November 17 2026 · 6 mins', authors: 'Matthew Hassan' },
    { picture: 'r2.jpg', topic: '#housing', topicHref: '/topic.housing', title: 'Q3 Australian dwelling finance: Bigger than expected investor pull back', href: '/economics/2026/11/q3-dwelling-finance', meta: 'November 11 2026 · 5 mins', authors: 'Matthew Hassan' },
    { picture: 'r3.jpg', topic: '#housing', topicHref: '/topic.housing', title: 'Australian dwelling prices: Housing downturn deepens', href: '/economics/2026/11/housing-downturn-deepens', meta: 'November 02 2026 · 5 mins', authors: 'Matthew Hassan' },
  ],
});

// The second article: its related cards come from the query index, not from authored rows.
const rbnzReview = articlePage({
  section: 'economics',
  slug: 'rbnz-december-2026-mps-review',
  title: 'Review of RBNZ December 2026 Monetary Policy Statement',
  topics: ['rbnz', 'interestrates', 'newzealand'],
  author: { name: 'Kelly Eckhold', path: '/authors/kelly-eckhold', role: 'Chief Economist, Westpac New Zealand' },
  publishedDisplay: '14:05 December 09 2026',
  publishedIso: '2026-12-09',
  readTime: '3 mins',
  standfirst: 'The RBNZ hiked the OCR to 3% as expected and revised up its forecasts for the OCR. Further hikes look likely from the first quarter of 2027.',
  image: 'l1.jpg',
  body: [
    'The Reserve Bank of New Zealand lifted the Official Cash Rate by 25 basis points to 3.00% at its December meeting, in line with market pricing and our own forecast. The accompanying statement was moderately hawkish: the projected OCR track was revised up by around 30 basis points through 2027.',
    'The Bank noted that inflation pressures have proved more persistent than expected in the September quarter, with non-tradables inflation still running above levels consistent with the midpoint of the target band. Capacity pressures in the labour market have eased only gradually.',
    { heading: 'Outlook' },
    'We now expect two further 25 basis point increases in the first half of 2027, taking the OCR to 3.50%, before an extended pause. The risks are tilted towards the Bank needing to do more if the housing market recovery broadens.',
    { bullets: [
      { lead: 'Decision:', rest: 'OCR raised 25bps to 3.00%.' },
      { lead: 'Guidance:', rest: 'projected OCR peak lifted to around 3.60% in late 2027.' },
      { lead: 'Our view:', rest: 'hikes in February and May 2027, then on hold.' },
    ] },
  ],
});


const outputs = {
  'nav.docx': nav,
  'footer.docx': footer,
  'index.docx': home,
  'economics.docx': economics,
  'markets.docx': markets,
  'thought-leadership.docx': thoughtLeadership,
  [`${ARTICLE_PATH.slice(1)}.docx`]: dwellingPrices,
  'economics/2026/12/rbnz-december-2026-mps-review.docx': rbnzReview,
};

for (const [relativePath, doc] of Object.entries(outputs)) {
  const target = path.join(outDir, relativePath);
  mkdirSync(path.dirname(target), { recursive: true });
  // eslint-disable-next-line no-await-in-loop
  writeFileSync(target, await Packer.toBuffer(doc));
  console.log('wrote', path.relative(process.cwd(), target));
}
