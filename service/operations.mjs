/**
 * The three things the service does, as data: name, HTTP route, zod input and
 * output, and the function that does the work. server.mjs routes to them,
 * openapi.mjs describes them and mcp.mjs registers them as tools, all by
 * iterating this array, so an operation added here appears on every front.
 *
 * `run(input, context)` receives input already validated against `input`.
 * `context` is what the operations need from the outside: `{ storage, eds,
 * imageHosts }`, wired once in server.mjs so this file needs no configuration.
 */
import { z } from 'zod';
import {
  articleBriefSchema, articlePaths, articleResultSchema, buildArticle, pagePathSchema,
} from './article.mjs';
import { BadRequest } from './errors.mjs';

const pagePathInput = z.object({ path: pagePathSchema });

const publishResultSchema = z.object({
  path: z.string(),
  live: z.object({ url: z.string(), status: z.number().optional() }),
});

const statusResultSchema = z.object({
  source: z.enum(['found', 'missing']).describe('Whether a source document exists for the path.'),
  preview: z.number().optional().describe('HTTP status of the preview copy; 200 when it exists.'),
  live: z.number().optional().describe('HTTP status of the live copy; 200 when it exists.'),
});

/**
 * Refuse to replace a document that already exists unless the brief says so.
 * The check asks Edge Delivery, which only sees SharePoint, so a local-storage
 * run skips it (nothing there to protect).
 */
async function assertNotOverwriting(brief, pagePath, { storage, eds }) {
  if (!storage.previewable || brief.overwrite) return;
  const existing = await eds.status(pagePath);
  if (existing.source === 'found') {
    throw new BadRequest(`a document already exists at ${pagePath}; pass a different "slug" or "overwrite": true`);
  }
}

export const operations = [
  {
    name: 'createArticle',
    method: 'POST',
    path: '/articles',
    summary: 'Create an article document in SharePoint and preview it',
    description: 'Builds the Word document for an article, writes it to the SharePoint content folder and renders it on the preview host. Returns the preview URL. Does not publish.',
    input: articleBriefSchema,
    output: articleResultSchema,
    async run(brief, context) {
      const { pagePath } = articlePaths(brief);
      await assertNotOverwriting(brief, pagePath, context);

      const built = await buildArticle(brief, { imageHosts: context.imageHosts });
      const stored = await context.storage.store(built.filePath, built.bytes);
      const warnings = [...built.warnings];

      let preview = null;
      if (stored.previewable) {
        preview = await context.eds.preview(pagePath);
      } else {
        warnings.push('UPLOAD_TARGET is local: the document was written to service/out and not previewed.');
      }
      return {
        path: pagePath,
        document: stored,
        preview,
        readTime: built.spec.readTime,
        published: built.spec.publishedIso,
        warnings,
      };
    },
  },
  {
    name: 'publishArticle',
    method: 'POST',
    path: '/articles/publish',
    summary: 'Publish a previewed article to the live site',
    description: 'Promotes a previewed article to the live site. Only call after the author has confirmed the preview.',
    input: pagePathInput,
    output: publishResultSchema,
    async run({ path: pagePath }, { eds }) {
      const status = await eds.status(pagePath);
      if (status.source === 'missing') throw new BadRequest(`no document found for ${pagePath}`);
      const live = await eds.publish(pagePath);
      return { path: pagePath, live };
    },
  },
  {
    name: 'articleStatus',
    method: 'GET',
    path: '/articles/status',
    summary: 'What Edge Delivery knows about an article path',
    description: 'Reports whether the path has a source document, a preview and a live copy.',
    input: pagePathInput,
    output: statusResultSchema,
    async run({ path: pagePath }, { eds }) {
      return eds.status(pagePath);
    },
  },
];
