/**
 * Prints what Adobe's converter makes of a .docx, with image data elided:
 *
 *   node content/lib/docx-check.mjs content/out/index.docx
 */
import { readFileSync } from 'node:fs';
import { docx2md } from '@adobe/helix-docx2md';

const file = process.argv[2];
const md = await docx2md(readFileSync(file), { log: console });
// eslint-disable-next-line no-console
console.log(md.replace(/src="data:[^"]*"/g, 'src="data:…"').replace(/\(data:image[^)]+\)/g, '(data:image…)'));
