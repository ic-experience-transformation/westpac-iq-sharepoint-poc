/**
 * A small vocabulary for writing Edge Delivery documents with the `docx`
 * package: the same things an author does in Word, as functions.
 *
 *   heading(level, text)       Heading 1..3
 *   para(...runs)              a paragraph of text, links and icons
 *   link(text, href)           a hyperlink; em()/strong() give the Sign in / Subscribe button styles
 *   image(file, w, h)          a picture, embedded from content/images
 *   bullets([...])             a bulleted list; each item is a run or an array of runs
 *   numbered([...])            a numbered list
 *   block(name, rows)          a block table: first row is the block name, then one row per authored row
 *   sectionBreak()             the horizontal rule that separates sections
 *   metadata({ key: value })   the page Metadata table
 *   sectionMetadata({ style }) a Section Metadata table
 *   document(children)         wraps everything into one Document with list numbering set up
 *
 * Why a helper file: the block shapes are documented once in the blocks and
 * fixtures; this keeps the Word side to one line per authored row so the two
 * stay easy to compare by eye.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, ImageRun,
  LevelFormat, Paragraph, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx';

const imagesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'images');

const HEADINGS = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3 };

/** Turn a string into a TextRun and leave runs alone, so callers can mix both. */
const toRun = (value) => (typeof value === 'string' ? new TextRun(value) : value);
const toRuns = (values) => values.flat().map(toRun);

/** A heading; `value` may be a string or a run such as a link, so a linked title stays a heading. */
export function heading(level, value) {
  return new Paragraph({ heading: HEADINGS[level], children: toRuns([value]) });
}

export function para(...runs) {
  return new Paragraph({ children: toRuns(runs) });
}

export function text(value, options = {}) {
  return new TextRun({ text: value, ...options });
}

/**
 * Edge Delivery turns a link to the site's own preview host into a relative
 * link, so site paths are written against PREVIEW_HOST.
 */
export const PREVIEW_HOST = 'https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.page';

export function link(label, href, options = {}) {
  const absolute = href.startsWith('/') ? `${PREVIEW_HOST}${href}` : href;
  return new ExternalHyperlink({
    link: absolute,
    children: [new TextRun({ text: label, style: 'Hyperlink', ...options })],
  });
}

/** Italic link: Edge Delivery renders it as an outlined (secondary) button. */
export const em = (label, href) => link(label, href, { italics: true });
/** Bold link: Edge Delivery renders it as a filled (primary) button. */
export const strong = (label, href) => link(label, href, { bold: true });

export function image(file, width, height) {
  const data = readFileSync(path.join(imagesDir, file));
  return new ImageRun({
    type: 'jpg', data, transformation: { width, height }, altText: { title: file, description: file, name: file },
  });
}

const listParagraph = (reference, item) => new Paragraph({
  numbering: { reference, level: 0 },
  children: toRuns([item]),
});

export const bullets = (items) => items.map((item) => listParagraph('bullets', item));
export const numbered = (items) => items.map((item) => listParagraph('numbered', item));

/** Everything a cell may hold: a string, a run, a paragraph, or a list of those. */
function toCellChildren(content) {
  const items = [content].flat();
  return items.map((item) => (item instanceof Paragraph ? item : new Paragraph({ children: toRuns([item]) })));
}

/**
 * A block table. `rows` is an array of rows; each row is an array of cells, or a
 * single cell value for one-cell rows. The header row spans the widest row and
 * a short row's last cell spans what is left.
 */
export function block(name, rows) {
  const normalised = rows.map((row) => (Array.isArray(row) ? row : [row]));
  const columns = Math.max(1, ...normalised.map((row) => row.length));
  const width = { size: 100, type: WidthType.PERCENTAGE };
  const header = new TableRow({
    children: [new TableCell({
      columnSpan: columns,
      width,
      children: [new Paragraph({ children: [new TextRun({ text: name, bold: true })] })],
    })],
  });
  const body = normalised.map((row) => new TableRow({
    children: row.map((cell, index) => new TableCell({
      columnSpan: index === row.length - 1 ? columns - row.length + 1 : 1,
      children: toCellChildren(cell),
    })),
  }));
  return new Table({ width, rows: [header, ...body] });
}

/** Word's "---" horizontal rule: an empty paragraph with a bottom border. */
export function sectionBreak() {
  return new Paragraph({
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, space: 1, color: 'auto' } },
    children: [],
  });
}

const keyValueTable = (name, entries) => block(name, Object.entries(entries).map(([key, value]) => [key, value]));

export const metadata = (entries) => keyValueTable('Metadata', entries);
export const sectionMetadata = (entries) => keyValueTable('Section Metadata', entries);

export function document(children) {
  return new Document({
    numbering: {
      config: [
        { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT }] },
        { reference: 'numbered', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT }] },
      ],
    },
    sections: [{ children: children.flat() }],
  });
}
