# Westpac IQ article service

One small Node service that turns an article brief (JSON) into a Word document in the
SharePoint content folder, previews it on Edge Delivery, and publishes it on request.
It is the piece an AI assistant calls: Copilot Studio through the OpenAPI description,
Claude or ChatGPT through the MCP endpoint. See `docs/AI-AUTHORING-PLAN.md`, step 2.

```text
brief JSON ──> service/article.mjs    (validate with zod, build .docx via content/lib/article-page.mjs)
           ──> service/storage.mjs    (graph: Microsoft Graph writes website/<section>/<yyyy>/<mm>/<slug>.docx;
                                       local: writes under service/out)
           ──> service/eds.mjs        (Admin API with a site API key: status, preview, publish)
           <── { path, document.editUrl, preview.url, warnings }
```

## Files

| File | Role |
|---|---|
| `server.mjs` | routing, bearer token, body reading (256 KB cap), error to status code mapping; nothing else |
| `operations.mjs` | the three operations as data: name, route, zod input and output, `run()`. HTTP, OpenAPI and MCP all iterate this array, so an operation added here appears on every front |
| `article.mjs` | the brief schema (the one description of the contract), derived values (slug, dates, read time), the hero image fetch, the document build |
| `storage.mjs` | `graphStorage(settings)` and `localStorage(dir)`, both `store(filePath, bytes) -> { location, editUrl, previewable }` |
| `openapi.mjs` | the OpenAPI document, schemas generated from zod with `zod-to-json-schema` |
| `mcp.mjs` | registers every operation as an MCP tool (`createArticle` -> `create_article`) |
| `graph.mjs`, `eds.mjs` | thin clients for Microsoft Graph and the Edge Delivery Admin API |
| `config.mjs` | reads `.env` and the process environment once; fails at startup when a required key is missing |
| `errors.mjs` | `BadRequest`, the one error that becomes an HTTP 400 |
| `*.test.mjs` | `node --test` suites for the pure parts |
| `copilot-studio/instructions.md`, `copilot-studio/mcp-connector.swagger.json` | the agent's instructions, and the Power Platform custom connector that wraps `/mcp` (below) |

## Run

```bash
cd service && npm install && npm start      # or: node service/server.mjs from the repo root
cd service && npm test
```

The service has its own `package.json` (zod, zod-to-json-schema, the MCP SDK, docx);
`content/lib` is shared with the document generator and resolves its `docx` from the
root `node_modules`, which is why `content/lib/word.mjs` owns the packing step.

Configuration comes from `service/.env` (never committed; gitignored) and the process
environment, which wins. `service/.env.example` lists every key. `SERVICE_ENV_FILE`
points at a different file; `SERVICE_ENV_FILE=` (empty) reads no file at all.

| Key | What |
|---|---|
| `EDS_ORG`, `EDS_SITE` | the Edge Delivery org and site; documents link to `https://main--{site}--{org}.aem.page` |
| `EDS_API_KEY` | a site API key with the `publish` role (`POST https://admin.hlx.page/config/{org}/sites/{site}/apiKeys.json` with `{"description":"…","roles":["publish"]}` using an admin's `x-auth-token`); one was issued on 9 December 2026, valid a year |
| `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` | the Entra app registration (below); required when `UPLOAD_TARGET` is `graph` |
| `SHAREPOINT_HOST`, `SHAREPOINT_SITE_PATH`, `SHAREPOINT_ROOT` | `bbulls.sharepoint.com`, `/sites/WestpacIQContent`, `website`; the first two required when `UPLOAD_TARGET` is `graph` |
| `SERVICE_TOKEN` | bearer token callers must present; empty disables the check, local use only |
| `UPLOAD_TARGET` | `graph` (default once `GRAPH_CLIENT_ID` is set) or `local` (writes under `service/out`, no preview, no overwrite check) |
| `IMAGE_HOSTS` | comma-separated hosts a brief's `image.url` may point at; empty allows any `https:` host |
| `PORT` | default 8787 |

A local run that needs no tenant:

```bash
cd service && UPLOAD_TARGET=local SERVICE_ENV_FILE= EDS_ORG=x EDS_SITE=y EDS_API_KEY=z node server.mjs
```

## Endpoints

| Route | Purpose |
|---|---|
| `POST /articles` | brief in; document written and previewed; `{ path, document, preview, readTime, published, warnings }` out |
| `POST /articles/publish` | `{ "path": "/economics/2026/12/slug" }`; promotes the preview to live |
| `GET /articles/status?path=…` | `{ source, preview, live }`: what Edge Delivery knows about a page |
| `GET /openapi.json` | the contract, for a Copilot Studio custom connector |
| `POST /mcp` | the same three operations as MCP tools `create_article`, `publish_article`, `article_status` (streamable HTTP, stateless; `GET /mcp` answers 405) |
| `GET /health` | liveness and the active upload target |

A brief:

```json
{
  "title": "Review of RBNZ December 2026 Monetary Policy Statement",
  "section": "economics",
  "topics": ["rbnz", "interestrates"],
  "standfirst": "The RBNZ hiked the OCR to 3% as expected…",
  "author": { "name": "Kelly Eckhold", "role": "Chief Economist, Westpac New Zealand" },
  "image": { "url": "https://…/hero.jpg", "alt": "Reserve Bank of New Zealand" },
  "body": [
    "First paragraph.",
    { "heading": "Outlook" },
    "Another paragraph.",
    { "bullets": [ { "lead": "Decision:", "rest": "OCR raised 25bps to 3.00%." }, "A plain bullet." ] }
  ]
}
```

Optional: `slug` (derived from the title), `published` (a calendar date `YYYY-MM-DD`,
today in Sydney by default), `readTime` (estimated from the body), `author.path` (derived
from the name), `overwrite` (`true` to replace a document that already exists at the
path; otherwise the call fails and asks for a different slug). `section` must be one of
`SECTIONS` and every topic one of `TOPICS`, both exported from
`content/lib/article-page.mjs`. Body items are exactly one of a string, `{heading}` or
`{bullets}`; `image.url` must be `https:`.

Anything the caller can fix comes back as HTTP 400 with `error` (one sentence) and
`issues` (one line per problem, such as `body.2: a body item is a string, {heading}, or
{bullets}`): invalid JSON, a body over 256 KB, a bad path, an unusable slug, an existing
document without `overwrite`, and every schema failure. Publishing is a separate call on
purpose: an assistant must show the preview and get a yes before it publishes.

The listing pages need no call: Edge Delivery's indexer adds the published article to
`/query-index.json` within about a minute and the `article-list` blocks read it. The
index definition that is live at tools.aem.live is kept in `content/query.yaml`.

## Entra app registration (once per tenant)

The service writes to SharePoint as an application, not as a person, so no user session
can expire under it. On the POC tenant the global admin does this; at Westpac it is an
IT request alongside the Adobe content-integration consent.

1. Entra admin centre > App registrations > New registration. Name `Westpac IQ article
   service`, single tenant, no redirect URI. Note the **Application (client) ID** and the
   **Directory (tenant) ID**.
2. Certificates & secrets > New client secret. Copy the value once; it goes in
   `GRAPH_CLIENT_SECRET`.
3. API permissions > Add a permission > Microsoft Graph > **Application permissions** >
   `Sites.Selected` > Add. Then **Grant admin consent**.
4. Grant the app write access to the one site. In Graph Explorer
   (https://developer.microsoft.com/graph/graph-explorer), signed in as the admin, with
   the `Sites.FullControl.All` delegated permission consented for the Explorer session:

   ```http
   GET https://graph.microsoft.com/v1.0/sites/bbulls.sharepoint.com:/sites/WestpacIQContent
   ```

   copy the `id`, then

   ```http
   POST https://graph.microsoft.com/v1.0/sites/{site-id}/permissions
   {
     "roles": ["write"],
     "grantedToIdentities": [{ "application": { "id": "<client id>", "displayName": "Westpac IQ article service" } }]
   }
   ```

5. Put the three values in `service/.env`, restart the service, and `GET /health` should
   report `"uploadTarget": "graph"`.

`Sites.Selected` scopes the app to that one site and nothing else in the tenant, which
is the permission model a bank will accept.

## Deploying

The server is plain Node (`http`, `fetch`, no framework) so it runs anywhere: an Azure
Function with a custom handler, an App Service, or a container. Put the four secrets in
Key Vault or the platform's app settings instead of `service/.env`, set `SERVICE_TOKEN`,
and front it with HTTPS. Copilot Studio reads `/openapi.json` to build its connector;
Claude Desktop takes the `/mcp` URL with the bearer token as a custom connector.

## Copilot Studio

Connect the service to a Copilot Studio agent as an MCP server (Tools > Add a tool >
New tool > Model Context Protocol): Server URL `https://<host>/mcp`, authentication
**API key**, type **Header**, name `x-api-key`, value the `SERVICE_TOKEN`. The agent
instructions to paste are in `copilot-studio/instructions.md`. For a first look the
host can be a Cloudflare quick tunnel (`cloudflared tunnel --url http://localhost:8787`),
whose URL changes on every start; for anything lasting, deploy the service (above).

### When the MCP dialog is unavailable: the custom connector route

Some environments refuse the dialog above with "Remote MCP servers aren't available in
this environment. Create a custom connector instead." (the bbulls developer environment
did, December 2026). The same endpoint then goes in as a Power Platform custom connector:

1. Power Apps or Power Automate > Custom connectors > New custom connector > **Import an
   OpenAPI file**, choose `copilot-studio/mcp-connector.swagger.json`, name it, Create.
   The file's `x-ms-agentic-protocol: mcp-streamable-1.0` is what makes Power Platform
   treat the one `POST /mcp` action as an MCP server.
2. On the connector's Test tab, **New connection**, paste the `SERVICE_TOKEN` as the API
   key (only the 48-character value). Testing `InvokeMCP` with `jsonrpc` 2.0, `id` 1,
   `method` tools/list should return 200 and the three tools.
3. In the agent, Plugins > search the connector name > Add, then set Authentication to
   **Shared account** with that connection. Connections all carry the connector's name, so
   if more than one exists the picker cannot tell them apart: keep a single connection
   whose Test-tab call returns 200, or the agent may bind to a stale key and report
   "Can't load tools" (the service log shows the 401).
4. The agent only answers once the environment has Copilot Credits. In a tenant without
   any, the free one-month **Microsoft Copilot Studio (Trial)** in the Microsoft 365
   marketplace ("License granting message capacity") supplies them; turn off its recurring
   billing before it renews as a paid plan.

The file's `host` is the current tunnel or deployment hostname; edit it (or the
connector's General tab) every time the service moves. This route is also why two
workarounds exist in the code: the connector runtime sends `Accept: application/json`
only, so `mcp.mjs` rewrites Accept and answers in JSON, and it opens a `GET /mcp`
stream while connecting, so `server.mjs` answers GET with 405 instead of hanging.

The server prints one line per request (time, route, user agent) to stdout, which is
how to watch the connector's handshake arrive.
