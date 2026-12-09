/**
 * The OpenAPI 3.0 description of the service, for a Copilot Studio custom
 * connector. Built by iterating operations.mjs; request and response schemas
 * are generated from each operation's zod schemas with zod-to-json-schema.
 */
import { zodToJsonSchema } from 'zod-to-json-schema';

const JSON_SCHEMA_OPTIONS = { target: 'openApi3' };

const toJsonSchema = (zodSchema) => zodToJsonSchema(zodSchema, JSON_SCHEMA_OPTIONS);

const errorResponse = (description) => ({
  description,
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          issues: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
});

/** A GET operation takes its input as query parameters, one per schema property. */
function queryParameters(inputSchema) {
  const required = inputSchema.required ?? [];
  return Object.entries(inputSchema.properties ?? {}).map(([name, schema]) => ({
    name,
    in: 'query',
    required: required.includes(name),
    schema,
  }));
}

function describeOperation(operation) {
  const input = toJsonSchema(operation.input);
  const described = {
    operationId: operation.name,
    summary: operation.summary,
    description: operation.description,
    responses: {
      200: {
        description: operation.summary,
        content: { 'application/json': { schema: toJsonSchema(operation.output) } },
      },
      400: errorResponse('The request cannot be carried out as sent; `issues` says what to change.'),
      401: errorResponse('Missing or wrong bearer token.'),
    },
  };
  if (operation.method === 'GET') {
    described.parameters = queryParameters(input);
  } else {
    described.requestBody = { required: true, content: { 'application/json': { schema: input } } };
  }
  return described;
}

export function openApiDocument(operations) {
  const paths = {};
  operations.forEach((operation) => {
    paths[operation.path] = {
      ...paths[operation.path],
      [operation.method.toLowerCase()]: describeOperation(operation),
    };
  });
  return {
    openapi: '3.0.3',
    info: {
      title: 'Westpac IQ article service',
      version: '0.1.0',
      description: 'Create, preview and publish Westpac IQ articles from a JSON brief.',
    },
    servers: [{ url: '/' }],
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    security: [{ bearer: [] }],
    paths,
  };
}
