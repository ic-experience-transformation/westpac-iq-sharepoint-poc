/**
 * A small vocabulary for writing Edge Delivery documents with the `docx`
 * package: the same things an author does in Word, as functions.
 *
 *   heading(level, text)       Heading 1..3
 *   para(...runs)              a paragraph of text, links and icons
 *   link(text, href)           a hyperlink; em()/strong() give the Sign in / Subscribe button looks
 *   image(file, w, h, alt)     a picture, embedded from content/images or from bytes
 *   setPreviewHost(host)       the site host that "/path" links are written against
 *   bullets([...])             a bulleted list; each item is a run or an array of runs
 *   numbered([...])            a numbered list
 *   block(name, rows)          a block table: the block name, then one row per authored row
 *   sectionBreak()             the horizontal rule that separates sections
 *   metadata({ key: value })   the page Metadata table
 *   sectionMetadata({ style }) a Section Metadata table
 *   document(children)         wraps everything into one Document with list numbering set up
 *   toBuffer(document)         the finished .docx bytes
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
  LevelFormat, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx';

const imagesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'images');

const HEADINGS = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
};

/** Turn a string into a TextRun and leave runs alone, so callers can mix both. */
const toRun = (value) => (typeof value === 'string' ? new TextRun(value) : value);
const toRuns = (values) => values.flat().map(toRun);

/** A heading; `value` may be a string or a run such as a link, so a linked title stays one. */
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
 * link, so site paths ("/economics") are written against the preview host of
 * the site the document is for. Each writer sets it once: the generator passes
 * its constant, the service passes the host built from its EDS_ORG and EDS_SITE.
 */
let previewHost = null;

export function setPreviewHost(host) {
  previewHost = host.replace(/\/$/, '');
}

export function link(label, href, options = {}) {
  if (href.startsWith('/') && !previewHost) {
    throw new Error('word.mjs: call setPreviewHost(host) before writing site links');
  }
  const absolute = href.startsWith('/') ? `${previewHost}${href}` : href;
  return new ExternalHyperlink({
    link: absolute,
    children: [new TextRun({ text: label, style: 'Hyperlink', ...options })],
  });
}

/** Italic link: Edge Delivery renders it as an outlined (secondary) button. */
export const em = (label, href) => link(label, href, { italics: true });
/** Bold link: Edge Delivery renders it as a filled (primary) button. */
export const strong = (label, href) => link(label, href, { bold: true });

/**
 * A picture. `source` is a file name in content/images (the generator) or a
 * Buffer of JPEG or PNG bytes (the service, after fetching an author-supplied
 * image). `alt` is the picture's alternative text, kept as Word's alt text.
 */
/** docx needs to be told the format; read it from the file's magic bytes. */
function imageType(data) {
  const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47];
  const isPng = data.length > 8 && PNG_SIGNATURE.every((byte, index) => data[index] === byte);
  return isPng ? 'png' : 'jpg';
}

export function image(source, width, height, alt = '') {
  const data = Buffer.isBuffer(source) ? source : readFileSync(path.join(imagesDir, source));
  const name = Buffer.isBuffer(source) ? alt || 'image' : source;
  return new ImageRun({
    type: imageType(data),
    data,
    transformation: { width, height },
    altText: { title: name, description: alt || name, name },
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
  return items.map((item) => {
    if (item instanceof Paragraph) return item;
    return new Paragraph({ children: toRuns([item]) });
  });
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
    border: {
      bottom: {
        style: BorderStyle.SINGLE, size: 6, space: 1, color: 'auto',
      },
    },
    children: [],
  });
}

const keyValueTable = (name, entries) => block(
  name,
  Object.entries(entries).map(([key, value]) => [key, value]),
);

export const metadata = (entries) => keyValueTable('Metadata', entries);
export const sectionMetadata = (entries) => keyValueTable('Section Metadata', entries);

export function document(children) {
  return new Document({
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [{
            level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
          }],
        },
        {
          reference: 'numbered',
          levels: [{
            level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT,
          }],
        },
      ],
    },
    sections: [{ children: children.flat() }],
  });
}

/**
 * The .docx bytes of a document. Lives here, next to document(), because docx
 * objects only work with the docx module instance that made them: a Packer
 * from a second copy of the package (the service has its own node_modules)
 * cannot read a Document built here.
 */
export const toBuffer = (doc) => Packer.toBuffer(doc);
