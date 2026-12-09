/**
 * The OpenAPI document is generated, not typed: its schemas must be exactly
 * what zod-to-json-schema makes of the zod schemas in article.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { articleBriefSchema, articleResultSchema } from './article.mjs';
import { operations } from './operations.mjs';
import { openApiDocument } from './openapi.mjs';
import { toolName } from './mcp.mjs';

const document = openApiDocument(operations);

test('every operation is on the HTTP contract', () => {
  const described = operations.map((operation) => {
    const method = operation.method.toLowerCase();
    return document.paths[operation.path][method].operationId;
  });
  assert.deepEqual(described, ['createArticle', 'publishArticle', 'articleStatus']);
});

test('the brief request schema is derived from the zod schema', () => {
  const requestSchema = document.paths['/articles'].post.requestBody.content['application/json'].schema;
  assert.deepEqual(requestSchema, zodToJsonSchema(articleBriefSchema, { target: 'openApi3' }));
  assert.ok('overwrite' in requestSchema.properties);
});

test('the create response schema is derived from the zod result schema', () => {
  const responseSchema = document.paths['/articles'].post.responses[200].content['application/json'].schema;
  assert.deepEqual(responseSchema, zodToJsonSchema(articleResultSchema, { target: 'openApi3' }));
});

test('a GET operation takes its input as query parameters', () => {
  const status = document.paths['/articles/status'].get;
  assert.equal(status.requestBody, undefined);
  assert.deepEqual(status.parameters.map((parameter) => [parameter.name, parameter.required]), [['path', true]]);
});

test('MCP tool names are the snake_case of the operation names', () => {
  assert.deepEqual(operations.map((operation) => toolName(operation.name)), ['create_article', 'publish_article', 'article_status']);
});
