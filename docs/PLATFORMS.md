# Platforms in the AI authoring flow

Every system an article passes through, from an author's chat message to a live page, with
what each one does, where to find it, and an example from the POC. Read it top to bottom and
you have walked one article through the whole chain. State as at 10 December 2026.

## The flow

```mermaid
flowchart LR
    subgraph author["Author surfaces"]
        CS[Copilot Studio\nPreview]
        M365[Microsoft 365\nCopilot app / Teams]
        WORD[Copilot in Word\nneeds M365 Copilot licence]
    end
    AGENT[Copilot Studio agent\nWestpac IQ Author]
    PP[Power Platform\ncustom connector + connection]
    TUN[Cloudflare tunnel\nHTTPS to the laptop]
    SVC[Article service\nNode, service/]
    ENTRA[Entra app registration\nclient id + secret]
    GRAPH[Microsoft Graph]
    SP[(SharePoint\nWestpacIQContent / website)]
    ADMIN[Edge Delivery admin API\nadmin.hlx.page]
    EDS[Edge Delivery site\naem.page / aem.live]
    IDX[query-index.json]

    CS --> AGENT
    M365 --> AGENT
    WORD -.-> AGENT
    AGENT -->|MCP tool call| PP
    PP -->|x-api-key| TUN --> SVC
    SVC -->|token| ENTRA
    SVC -->|upload .docx| GRAPH --> SP
    SVC -->|preview / publish| ADMIN
    ADMIN -->|reads document| SP
    ADMIN --> EDS --> IDX
```

Two things never happen: Graph never calls the service (the service always calls out), and
the agent never touches SharePoint or Edge Delivery directly. The service is the only piece
that holds those credentials.

## Where we intend to take it

The custom service exists because nothing else could build the Word document. Once the
article layout lives in SharePoint as a template, the remaining work (fill, save, preview,
publish) is native Power Platform, and the service, the custom connector and the tunnel go.

```mermaid
flowchart LR
    subgraph author["Author surfaces"]
        M365[Microsoft 365\nCopilot app / Teams]
        WORD[Copilot in Word\nor a person in Word]
    end
    AGENT[Copilot Studio agent\nWestpac IQ Author]
    subgraph flows["Agent flows (Power Automate, called as tools)"]
        CREATE[create_article flow]
        PUBLISH[publish_article flow]
    end
    TPL[(SharePoint\narticle-template.docx\nlibrary template, content controls)]
    WOL[Word Online connector\nPopulate a Word template]
    SPC[SharePoint connector\nCreate file in\nwebsite/section/yyyy/mm]
    HTTP[HTTP action\nadmin.hlx.page\npreview and live]
    SP[(SharePoint\nWestpacIQContent / website)]
    EDS[Edge Delivery site\naem.page / aem.live]
    IDX[query-index.json]

    M365 --> AGENT
    AGENT -->|brief| CREATE
    AGENT -->|path| PUBLISH
    CREATE --> WOL
    TPL --> WOL
    WOL -->|filled .docx| SPC --> SP
    CREATE --> HTTP
    PUBLISH --> HTTP
    HTTP -->|reads document| SP
    HTTP --> EDS --> IDX
    WORD -->|New > Westpac IQ article| TPL
    WORD -->|saves into folder, sidekick preview| SP
```

What changes against the diagram above:

| Today | Target |
|---|---|
| Article layout in code (`content/lib/article-page.mjs`) | One `article-template.docx` in the `website` library, registered as a library template; editors change it in Word |
| Article service (Node) builds the document and orchestrates | Two agent flows: Word Online "Populate a Microsoft Word template", SharePoint "Create file", HTTP to the admin API |
| Custom connector + API key connection + Cloudflare tunnel | Gone; the agent calls the flows directly and the flows use their own connections |
| Entra app registration + Graph calls | Gone; the SharePoint connector runs as a service account |
| Edge Delivery API key in `service/.env` | In the HTTP action's connection |
| MCP endpoint for Claude / ChatGPT | Dropped, unless a thin MCP front is kept for parity later |
| Brief rules in a tested zod schema | Agent instructions plus Condition steps in the flow |

Sequence: build and register the template first (both futures need it), point the existing
service at it to prove the template renders, then build the two flows against the same
template, publish one article through them, and only then retire the service, connector and
tunnel. Known limit: the populate-template action handles fixed fields and repeating
paragraphs well, but headings and bullet lists inside the body and inline images need the
template designed for them up front.

## The platforms, in the order an article meets them

### 1. Copilot Studio

| | |
|---|---|
| Role | Where the agent is built: instructions, model, plugins (tools), channels, and the Preview chat used for testing. |
| URL | https://copilotstudio.microsoft.com (environment "Hashim Raza's Environment", id `e4db41f7-8389-ee59-958e-1474712333c2`) |
| What we did | Created the agent **Westpac IQ Author**, pasted `service/copilot-studio/instructions.md`, attached the article service as a plugin, published it to the Microsoft 365 and Teams channel, submitted it to the org catalogue. |
| Example | Brief typed in Preview: "Write an Economics article on the RBA's December decision. Notes: cash rate held at 4.85% …". The agent drafted, waited for approval, called `create_article`, then on "publish it" called `publish_article`. About 17 Copilot Credits for the conversation. |
| Needs | A Power Platform environment with Dataverse, and Copilot Credits in the tenant. |

### 2. Power Platform admin centre and Power Apps Developer Plan

| | |
|---|---|
| Role | Environments. An agent must live in an environment that has a Dataverse database. |
| URL | https://admin.powerplatform.microsoft.com (Environments, Billing > Licenses > Copilot Studio) and https://aka.ms/PowerAppsDevPlan |
| What we did | The trial tenant's default environment had no Dataverse and no capacity to add one, so a free **Power Apps Developer Plan** environment was created; it comes with Dataverse. |
| Example | Power Apps > Tables in that environment lists Account, Contact and the other standard tables, which is the sign Dataverse exists. |

### 3. Power Platform custom connector and connection (Power Apps / Power Automate)

| | |
|---|---|
| Role | The bridge from the agent to our service. The connector is a Swagger 2.0 description of one `POST /mcp` action flagged `x-ms-agentic-protocol: mcp-streamable-1.0`, which makes Power Platform treat it as an MCP server and discover its tools. The connection holds the API key and adds it as the `x-api-key` header. |
| URL | https://make.powerautomate.com/environments/e4db41f7-8389-ee59-958e-1474712333c2/connections/custom (the Power Apps equivalent is `make.powerapps.com/environments/<id>/customconnectors`) |
| What we did | Imported `service/copilot-studio/mcp-connector.swagger.json` as **Westpac IQ articles**, created a connection with the service token, tested `InvokeMCP` with `tools/list` (200, three tools). The agent uses it with Authentication = Shared account. |
| Example | Test tab, operation InvokeMCP, body `jsonrpc` 2.0, `id` 1, `method` tools/list, returns `create_article`, `publish_article`, `article_status`. |
| Gotchas | The Copilot Studio "Add MCP server" dialog was unavailable in this environment, hence the connector route. Connections all carry the connector's name; keep only one that tests green. The `host` in the Swagger file is the tunnel hostname and must change when the service moves. |

### 4. Cloudflare quick tunnel

| | |
|---|---|
| Role | Gives the service running on the laptop a public HTTPS address so Microsoft's cloud can reach it. Temporary: the hostname changes every restart. |
| URL | `https://<random-words>.trycloudflare.com/mcp` (currently `preventing-sacred-defining-nail.trycloudflare.com`); started with `cloudflared tunnel --url http://localhost:8787` |
| Example | Service log line when the agent calls: `POST /mcp 200 MicrosoftCopilotStudio-AgenticLoop/1.0`. |
| Replace with | An Azure App Service or Function hosting `service/` with a stable hostname (plan step 5). |

### 5. Article service (this repository, `service/`)

| | |
|---|---|
| Role | The only code we wrote for the chain. Turns a brief (title, section, topics, author, standfirst, body items) into a correctly structured Word document, uploads it to SharePoint, and drives Edge Delivery preview and publish. Exposes the same three operations as REST, OpenAPI and MCP. |
| URL | Local `http://localhost:8787`; endpoints `POST /articles`, `POST /articles/publish`, `GET /articles/status`, `POST /mcp`, `GET /openapi.json`, `GET /health`. Docs: `service/README.md`. |
| What we did | Built and tested it (18 tests), added the Power Platform workarounds (GET /mcp answers 405, JSON-only Accept accepted), one log line per request. |
| Example | Tool result returned to the agent: preview URL, SharePoint document link, path `/economics/2026/12/rba-holds-at-485-in-december`, read time, and the warning "no image supplied, placeholder used". |

### 6. Microsoft Entra ID (app registration)

| | |
|---|---|
| Role | The service's identity for Microsoft Graph. App-only (client credentials): no user signs in, so it works unattended and does not expire with a user session. |
| URL | https://entra.microsoft.com > App registrations > **Westpac IQ article service** (client id `517ae2ce-7b03-4a8b-91ea-e131f359bd8b`) |
| What we did | Registered the app, added application permission `Sites.Selected`, created a client secret (12 months, stored only in `service/.env`), granted the app write access to the one SharePoint site through Graph Explorer. |
| Example | Token request: `POST https://login.microsoftonline.com/<tenant id>/oauth2/v2.0/token` with scope `https://graph.microsoft.com/.default`. |

### 7. Microsoft Graph

| | |
|---|---|
| Role | Microsoft 365's single API. The service uses it to find the site, ensure the year/month folder and upload the `.docx`. Graph never calls us. |
| URL | `https://graph.microsoft.com/v1.0`; try calls by hand at https://developer.microsoft.com/graph/graph-explorer |
| What we did | Granted the app on the site (`POST /sites/{site id}/permissions`, 201 Created). Code in `service/graph.mjs`. |
| Example | Upload: `PUT /sites/{site id}/drive/root:/website/economics/2026/12/rba-holds-at-485-in-december.docx:/content`. List the folder in Graph Explorer: `GET /sites/bbulls.sharepoint.com:/sites/WestpacIQContent:/drive/root:/website/economics/2026/12:/children`. |

### 8. SharePoint (content source)

| | |
|---|---|
| Role | Where the articles live as Word documents, and what Edge Delivery reads. The folder tree is the site's URL tree. |
| URL | https://bbulls.sharepoint.com/sites/WestpacIQContent/Shared%20Documents/website |
| What we did | Team site "Westpac IQ Content", `website/` root with `nav.docx`, `footer.docx`, `index.docx`, section folders, `query-index.xlsx` created by the indexer. Setup in `docs/SETUP-GUIDE.md`. |
| Example | `website/economics/2026/12/rba-holds-at-485-in-december.docx`, openable in Word Online from the link the agent returns. |

### 9. Edge Delivery admin API

| | |
|---|---|
| Role | Adobe's control plane: preview and publish a path, reindex, read status, change site config. Authenticated with a site API key that has the `publish` role. |
| URL | `https://admin.hlx.page/preview|live|status|index/ic-experience-transformation/westpac-iq-sharepoint-poc/main/<path>`; config UI at https://tools.aem.live |
| What we did | Issued the API key (valid to December 2027, in `service/.env`), registered the SharePoint content source at https://admin.hlx.page/register, set the query index definition (`content/query.yaml`). |
| Example | `POST .../preview/.../economics/2026/12/rba-holds-at-485-in-december` after upload; `POST .../live/...` on "publish it". |

### 10. Edge Delivery site and query index

| | |
|---|---|
| Role | The rendered site. Preview host for checking, live host for the public. The query index is a JSON list of every published article's metadata; the home and section pages read it, so a new article appears in listings about a minute after publish. |
| URL | Preview `https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.page/`, live `https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.live/`, index `.../query-index.json`. Code: GitHub `ic-experience-transformation/westpac-iq-sharepoint-poc`. |
| Example | https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.live/economics/2026/12/rba-holds-at-485-in-december, listed on `/economics` and the home page. |

### 11. Microsoft 365 admin centre

| | |
|---|---|
| Role | Licences, trials and agent governance for the tenant. Where an admin approves a Copilot Studio agent for everyone, and where the Copilot credit and Copilot licence trials were taken. |
| URL | https://admin.cloud.microsoft : Agents > All agents > Requests (approval), Marketplace (trials), Billing > Your products (renewals), Users (licence assignment) |
| What we did | Approved the publish request for **Westpac IQ Author** (All users, pre-installed). Started the free one-month **Microsoft Copilot Studio (Trial)** for Copilot Credits. The **Microsoft 365 Copilot Business (Trial)** is the step for Copilot in Word. |
| Example | Before credits: Preview said "This agent can't respond because its environment is out of Copilot Credits". After: it answered. |
| Watch | Both trials renew as paid plans (Copilot Studio on 8 January 2027, about A$359 a month) unless recurring billing is turned off under Your products. |

### 12. Microsoft 365 Copilot app and Teams (author surface)

| | |
|---|---|
| Role | Where an author actually talks to the agent once it is published: the Copilot app's Agents list and store, and the Teams app. Business Basic users have Copilot Chat; agent usage is billed from the tenant's Copilot Credits. |
| URL | https://m365.cloud.microsoft/chat (redirects to copilot.cloud.microsoft); Plugins > search "Westpac". Teams: Apps > Built by your org. |
| What we did | Added the agent and ran the AUD markets brief from inside the Copilot app; it asked for the missing figures instead of inventing them, then created the preview on "keep it short". |
| Example | https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.page/markets/2026/12/audusd-finds-support-near-064-as-the-usd-softens-after-the-fomc |

### 13. Copilot in Word (author surface, pending)

| | |
|---|---|
| Role | The same agent reached from the Copilot pane inside Word, for authors who want to stay in the document. |
| Needs | A **Microsoft 365 Copilot** licence per user (Business Basic alone shows no Copilot in Word). The trial is in the marketplace; assign the licence under Users > Licenses and apps, then allow up to an hour. |
| Status | Not yet verified in this tenant. Westpac, with existing Copilot seats, would only need the agent published, which is done. |

## Where the credentials sit

| Secret | Used by | Lives in |
|---|---|---|
| Service token (`x-api-key`) | Power Platform connection → service | `service/.env` and the Power Platform connection |
| Entra client secret | service → Graph | `service/.env` only |
| Edge Delivery site API key | service → admin.hlx.page | `service/.env` only |
| Adobe admin token (`auth_token`, 24 h) | one-off site configuration by a person | not stored in the repo |

## Swapping to Westpac's tenant

Change the Entra app, tenant id, SharePoint host and site path in `service/.env`; register their SharePoint as the content source on admin.hlx.page; import the connector into their Power Platform environment and create the connection; publish the agent there. The agent instructions, the service and the site code do not change.
