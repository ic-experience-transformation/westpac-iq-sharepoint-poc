/**
 * The Westpac IQ page pieces as Word content, shared by the document generator
 * (content/build-docs.mjs) and the article service (service/). Each function
 * returns docx elements following the block shapes in blocks/<name>/<name>.js.
 */
import {
  block, bullets, document, heading, image, link, metadata, para,
  sectionBreak, sectionMetadata, text,
} from './word.mjs';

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

/**
 * The site's vocabulary. Articles live under one of the SECTIONS; an article's
 * topics come from TOPICS, which is also the "Browse topics" list on every page.
 * The service validates briefs against both, so a new section or topic is added
 * here and nowhere else.
 */
const SECTIONS = ['economics', 'markets', 'thought-leadership'];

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

/**
 * An article page from a plain spec, so new articles are one object each.
 * `body` is a list of paragraphs: strings, or { heading }, or { bullets: [...] }.
 * `image` is a file name in content/images or a Buffer; `imageAlt` its alt text.
 */
function articlePage(spec) {
  const body = spec.body.map((item, index) => {
    if (typeof item === 'string') return para(item);
    if (item.heading) return heading(2, item.heading);
    if (item.bullets) {
      return bullets(item.bullets.map((bullet) => {
        if (bullet.lead) return [text(`${bullet.lead} `, { bold: true }), bullet.rest];
        return bullet;
      }));
    }
    // Reaching here means a caller sent a shape this builder does not know; a
    // blank paragraph would hide that in the finished document.
    throw new Error(`articlePage: body item ${index} is not a string, { heading } or { bullets }`);
  });
  const related = spec.related ?? [];

  // The topic chips: "#rbnz #interestrates", each a link, separated by a space.
  const topicChips = [];
  spec.topics.forEach((topic, index) => {
    if (index > 0) topicChips.push(' ');
    topicChips.push(link(`#${topic}`, `/topic.${topic}`));
  });

  return document([
    block('Article Header', [
      [[para(...topicChips)]],
      [[heading(1, spec.title)]],
      [[para(image('author.jpg', 48, 48)), para(link(spec.author.name, spec.author.path)), para(spec.author.role)]],
      spec.publishedDisplay,
      [[para(spec.standfirst)]],
      image(spec.image, 505, 284, spec.imageAlt),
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

export {
  heroArticle, card, subscribeCta, SECTIONS, TOPICS, topics, articleList, articlePage,
};
