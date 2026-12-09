import { readFileSync } from 'node:fs';
import { docx2md } from '@adobe/helix-docx2md';
const file = process.argv[2];
const md = await docx2md(readFileSync(file), { log: console });
console.log(md.replace(/src="data:[^"]*"/g, 'src="data:…"').replace(/\(data:image[^)]+\)/g, '(data:image…)'));
