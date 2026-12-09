/**
 * The operations as MCP tools over stateless streamable HTTP, for Claude and
 * ChatGPT. Every operation in operations.mjs becomes one tool; the tool's input
 * and output schemas are the operation's zod schemas, so there is nothing to
 * keep in step by hand.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

/** "createArticle" -> "create_article": MCP tool names are snake_case by convention. */
export const toolName = (operationName) => operationName.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

export function createMcpServer(operations, context) {
  const server = new McpServer({ name: 'westpac-iq-articles', version: '0.1.0' });
  operations.forEach((operation) => {
    server.registerTool(toolName(operation.name), {
      title: operation.summary,
      description: operation.description,
      inputSchema: operation.input,
      outputSchema: operation.output,
    }, async (input) => {
      const result = await operation.run(input, context);
      // structuredContent is what a client validates against outputSchema; the
      // text copy is for clients that only read content.
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        structuredContent: result,
      };
    });
  });
  return server;
}

/** Stateless: a fresh server and transport per request, nothing kept between calls. */
export async function handleMcp(req, res, body, operations, context) {
  const server = createMcpServer(operations, context);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}
