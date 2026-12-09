/**
 * The Westpac IQ article service.
 *
 *   node service/server.mjs        (or: cd service && npm start)
 *
 * One small HTTP server with three faces on the same operations (operations.mjs):
 *
 *   POST /articles, POST /articles/publish, GET /articles/status   plain JSON over HTTP
 *   GET  /openapi.json        the contract, for a Copilot Studio custom connector
 *   POST /mcp                 the same operations as MCP tools (GET answers 405)
 *   GET  /health
 *
 * Every call except /health and /openapi.json needs `Authorization: Bearer <SERVICE_TOKEN>`.
 * This file only routes, checks the token, reads bodies and maps errors to
 * status codes; the article logic is the asset and lives in the other files.
 */
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { setPreviewHost } from '../content/lib/word.mjs';
import { config } from './config.mjs';
import { EdsClient } from './eds.mjs';
import { graphStorage, localStorage } from './storage.mjs';
import { operations } from './operations.mjs';
import { handleMcp } from './mcp.mjs';
import { openApiDocument } from './openapi.mjs';
import { BadRequest, badRequestFromZod } from './errors.mjs';

const MAX_BODY_BYTES = 256 * 1024;

// Documents link to the site they are written for, so the writer learns the host first.
setPreviewHost(config.eds.previewHost);

/** What the operations need from the outside, wired once. */
const context = {
  storage: config.uploadTarget === 'graph' ? graphStorage(config.graph) : localStorage(config.localOutDir),
  eds: new EdsClient(config.eds),
  imageHosts: config.imageHosts,
};

/** "POST /articles" -> the operation, so routing is a lookup rather than an if-chain. */
const routes = new Map(operations.map((operation) => [`${operation.method} ${operation.path}`, operation]));

const openapi = openApiDocument(operations);

function send(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload, null, 2));
}

/** The request body as JSON. Oversized bodies and invalid JSON are the caller's problem (400). */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let received = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      received += chunk.length;
      if (received > MAX_BODY_BYTES) {
        // Stop keeping the bytes but let the stream run on: destroying the socket
        // here would leave the caller with a reset instead of the 400 and its message.
        tooLarge = true;
        chunks.length = 0;
        reject(new BadRequest(`body is larger than ${MAX_BODY_BYTES / 1024} KB`));
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      if (tooLarge) return;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new BadRequest('body is not valid JSON'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * Callers prove themselves with the service token, either as
 * `Authorization: Bearer <token>` (Claude, curl) or as `x-api-key: <token>`
 * (Copilot Studio's API-key connection sends a bare value in a named header).
 * Constant-time comparison, so a wrong token takes as long to reject as a nearly right one.
 */
function authorised(req) {
  if (!config.serviceToken) return true;
  const apiKey = req.headers['x-api-key'];
  const presented = Buffer.from(apiKey || req.headers.authorization || '');
  const expected = Buffer.from(apiKey ? config.serviceToken : `Bearer ${config.serviceToken}`);
  return presented.length === expected.length && timingSafeEqual(presented, expected);
}

/** A GET operation reads its input from the query string, the others from the body. */
async function readInput(req, url, operation) {
  if (operation.method === 'GET') return Object.fromEntries(url.searchParams);
  return readBody(req);
}

async function runOperation(req, res, url, operation) {
  const parsed = operation.input.safeParse(await readInput(req, url, operation));
  if (!parsed.success) throw badRequestFromZod(parsed.error, operation.name === 'createArticle' ? 'brief' : 'request');
  return send(res, 200, await operation.run(parsed.data, context));
}

/**
 * One line per request (time, route, status, user agent) so a connector handshake, such
 * as Copilot Studio probing /mcp, can be followed from the terminal without a debugger.
 * Written when the response finishes so refused calls show their 401; never logs the token.
 */
function logRequest(req, res, route) {
  res.on('finish', () => {
    // eslint-disable-next-line no-console
    console.log(new Date().toISOString(), route, res.statusCode, req.headers['user-agent'] || '');
  });
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const route = `${req.method} ${url.pathname}`;
  logRequest(req, res, route);

  if (route === 'GET /health') return send(res, 200, { ok: true, uploadTarget: config.uploadTarget });
  if (route === 'GET /openapi.json') return send(res, 200, openapi);
  if (!authorised(req)) return send(res, 401, { error: 'missing or wrong bearer token' });

  try {
    if (url.pathname === '/mcp') {
      // Stateless: nothing to stream, so a GET (an SSE subscription) would hang
      // forever. The Power Platform connector behind Copilot Studio opens one while
      // connecting; answer 405 as the spec allows. Its other quirk, the Accept header,
      // is handled in mcp.mjs: drop both together if that connector goes away.
      if (req.method === 'GET') return send(res, 405, { error: 'stateless MCP: POST only' });
      const body = req.method === 'POST' ? await readBody(req) : undefined;
      return await handleMcp(req, res, body, operations, context);
    }
    const operation = routes.get(route);
    if (operation) return await runOperation(req, res, url, operation);
    return send(res, 404, { error: `no route ${route}` });
  } catch (error) {
    if (error instanceof BadRequest) {
      return send(res, 400, { error: error.message, issues: error.issues });
    }
    // A ZodError here means an operation validated something itself; same answer for the caller.
    if (error instanceof z.ZodError) {
      const asBadRequest = badRequestFromZod(error);
      return send(res, 400, { error: asBadRequest.message, issues: asBadRequest.issues });
    }
    // eslint-disable-next-line no-console
    console.error(error);
    return send(res, 500, { error: error.message });
  }
}

createServer(handle).listen(config.port, () => {
  // eslint-disable-next-line no-console
  console.log(`article service on http://localhost:${config.port} (uploads: ${config.uploadTarget})`);
});
