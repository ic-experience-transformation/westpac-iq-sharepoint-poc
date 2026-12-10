# AI authoring for Westpac IQ on SharePoint: plan and estimate

**Goal.** An author tells an AI assistant (Microsoft Copilot first; Claude or ChatGPT later)
"write an Economics article on X from these notes and publish it", and a few minutes later
the article is live on the Edge Delivery site in the Westpac IQ design, listed on the home
and section pages, with the Word document sitting in SharePoint for anyone to edit afterwards.

**Status today (9 December 2026).** Everything up to and including "a Word document in
SharePoint becomes a themed page" works and is live, see `SETUP-GUIDE.md`. What is missing
is the automation around it: a listing that updates itself, a service that writes and
publishes documents, and the assistant on top.

**Headline estimate.** One engineer who knows Edge Delivery and the Microsoft stack,
licensing and access in hand: **about 7 working days** to the full Copilot Studio demo,
**2 days** to a reduced demo (Copilot in Word plus the self-updating listing). Calendar time
is longer than effort because of provisioning waits; allow **two weeks** end to end.

---

## 1. How it fits together

```mermaid
flowchart LR
  A[Author in Copilot / Teams] -->|brief: title, section, topics, notes| B[Copilot Studio agent]
  B -->|JSON| C[Article service<br/>HTTP + MCP]
  C -->|build .docx| D[Word document]
  C -->|Microsoft Graph| E[(SharePoint<br/>website/ folder)]
  C -->|Admin API, API key| F[Edge Delivery<br/>preview / publish]
  E -->|AEM Content Integration| F
  F --> G[aem.live page +<br/>query index]
  G --> H[article-list block<br/>home and section pages]
  I[Claude / ChatGPT] -->|MCP| C
```

Three new parts, in the order to build them:

| Part | What it is | Why it is needed |
|---|---|---|
| **Self-updating listing** | A query index in the site config plus an `article-list` block that reads `query-index.json` and renders the existing cards | Today the home page cards are typed by hand. Without this, a published article does not appear anywhere, and the demo has no payoff moment. |
| **Article service** | One HTTP endpoint: article JSON in, SharePoint document and preview/live URLs out. Also exposed as an MCP server. | Does the three things an assistant cannot do reliably on its own: build a correct Word document, place it in the right folder, and call Edge Delivery. One place to validate and audit. |
| **Copilot Studio agent** | An agent with one action (the service) and a short conversation: collect the brief, show the preview, publish on confirmation | The author-facing part. Copilot Studio is what a Microsoft shop will accept; the same service serves Claude or ChatGPT through MCP. |

The service is the asset. If Westpac later prefers a Teams bot, a Power App or a different
assistant, the service does not change.

---

## 2. The author's experience, when done

1. In Teams (or copilot.microsoft.com) the author opens the "Westpac IQ Author" agent.
2. "Draft an Economics article: RBNZ December decision. Notes: hiked to 3%, forecasts
   revised up, next hike likely Q1 2027. Author Kelly Eckhold, topics rbnz, interestrates."
3. The agent drafts the standfirst and body, proposes a title and slug, and asks for a hero
   image or picks a placeholder.
4. On "looks good", the agent calls the service. The service writes
   `website/economics/2026/12/rbnz-december-decision.docx` to SharePoint, previews it, and
   returns the `.aem.page` link. The agent shows the link.
5. The author checks the preview, says "publish". The service publishes the article and
   re-publishes the query index; the agent returns the `.aem.live` link.
6. The home page and the Economics page now list the article. The Word document is in
   SharePoint; a human can open it in Word, fix a typo, and republish with the sidekick.

Guardrail baked in: the agent never publishes without an explicit "publish" in the same
conversation, and every call is logged with the author's identity.

---

## 3. Build steps and effort

Effort is for one engineer with money and access not a constraint. "Prereq" marks things
that take calendar time regardless of effort.

### Step 0: Access and licensing (prereq, 0.5 day of effort, 1 to 5 days calendar)

| Item | Where | Notes |
|---|---|---|
| Microsoft 365 Copilot licence for the demo author | M365 admin centre | Only needed for the Copilot-in-Word route and for the agent to appear in the Copilot app. |
| Copilot Studio capacity | Power Platform admin centre | Pay-as-you-go against an Azure subscription, or a credit pack. Also needs a Power Platform environment and the Copilot Studio Author role. |
| Azure subscription | portal.azure.com | Hosts the article service (Function App) and the pay-as-you-go meter. |
| Entra app registration for the service | Entra admin centre | Application permission `Sites.Selected` on Microsoft Graph, then grant the app write on the Westpac IQ Content site. Client secret or certificate. On the POC tenant you are global admin; at Westpac this is an IT request. |
| Edge Delivery API key | Admin API, `/config/{org}/sites/{site}/apiKeys.json` | A key with the `publish` role for the service. Replaces the 24-hour user token and does not depend on anyone's login. |

### Step 1: Self-updating listing (1 day) — DONE 9 December 2026

Built and proven live: publishing a second article made it appear on the home page, the
Economics page and the first article's related section with no other edit. Learned on
the way: the index definition is posted as YAML to
`/config/{org}/sites/{site}/content/query.yaml`; the indexer creates `query-index.xlsx`
in the SharePoint folder on its first run, that sheet needs one preview and publish, and
after that the served `/query-index.json` refreshes by itself about 30 seconds after
each publish. The home page keeps its curated card wells for now and adds an
index-driven "Latest articles" section; the section pages are fully index-driven.

- Add an index to the site config (tools.aem.live or Admin API) over `/economics/**`,
  `/markets/**`, `/thought-leadership/**` with columns: path, title, description, image,
  author, author role, published, read time, section, topics, secure. These come from each
  article's Metadata table, which the generator already writes.
- Build `blocks/article-list`: reads `query-index.json`, filters by section or topic from
  the block's authored cells, sorts by published date, renders the same card markup as
  `cards` (reuse `renderCard`). Variants: `supporting` (2 newest after the featured one),
  `latest` (3 per section), `related` (same topics, excluding the current article).
- Replace the hand-typed `Cards` tables in `index.docx` with `Article List` tables; add
  `economics.docx`, `markets.docx`, `thought-leadership.docx` listing pages (`hero-article
  banner` on a `light` band, then `article-list`).
- Preview, publish, and confirm a newly published article appears without touching the home
  document.

Done when: publishing a new article document makes it appear on the home and section pages
within a minute, with no other edit.

### Step 2: Article service (2 days) — END-TO-END PROVEN 10 December 2026

With the Entra app registration (application permission `Sites.Selected`, write granted on
the one site through Graph), one `POST /articles` with a JSON brief wrote the Word document
into `website/economics/2026/12/` through Microsoft Graph and previewed it; `POST
/articles/publish` took it live; about 70 seconds later the indexer had it and it led the
home page, the Economics page and the related section of another article. No person
touched SharePoint or the sidekick.

- Azure Function App, Node 22, one `POST /articles` endpoint and one `POST /articles/{slug}/publish`.
  Input schema: `title, section, slug?, topics[], standfirst, body (markdown), author
  {name, role, path}, published (ISO), readTime?, image {url | base64}?, secure?`.
- Document builder: move `content/lib/word.mjs` into a shared package and add a markdown
  to Word paragraph mapper (headings, paragraphs, bullets, bold, links, images). Validate
  before building: section in the allowed three, slug kebab-case and unique, topics known,
  author exists.
- SharePoint writer: Microsoft Graph with the app registration; `PUT` the `.docx` under
  `website/{section}/{yyyy}/{mm}/{slug}.docx`, creating folders as needed; upload the hero
  image next to it and reference it from the document.
- Publisher: Admin API `preview` with the API key, return the `.aem.page` URL; on publish,
  `live` for the article and `preview`+`live` for the query index so listings refresh.
- Return a result the assistant can read back: paths, URLs, warnings (for example "no image
  supplied, placeholder used").
- Expose the same two operations as an MCP server (streamable HTTP) with the same JSON
  schema, so Claude Desktop and ChatGPT can author through it. Auth: a bearer token per
  assistant for the POC; OAuth in front for production.
- Audit log: who, when, which document, which action, to Application Insights.

Done when: `curl` with a JSON brief produces a live article and the agent-facing OpenAPI
description is published.

**Step 2: built on 9 December 2026, what differs from the plan.** The service is in
`service/` (`service/README.md`), a plain Node HTTP server rather than an Azure Function
so it runs anywhere; the function host is a deployment choice left to step 5. The brief's
body is structured JSON (strings, `{heading}`, `{bullets}`) instead of markdown, because an
assistant produces structure more reliably than it produces markdown that then has to be
parsed. The hero image comes by URL only (`https:`, optional host allow-list), not base64,
and is embedded in the document rather than uploaded next to it. A third operation,
`articleStatus`, was added so an assistant can tell "previewed" from "live". The query
index is not re-published on publish: the indexer refreshes `/query-index.json` on its
own about 30 seconds after each publish (learned in step 1), so there is nothing to do.
Validation covers section, topic list, slug shape and a real calendar date; "slug unique"
is an overwrite check against Edge Delivery (`overwrite: true` to replace), and "author
exists" is not checked, since there are no author pages yet. The audit log is not built.

### Step 3: Copilot Studio agent (1.5 days) — END-TO-END PROVEN 10 December 2026

The platform-by-platform walk-through of the proven chain, with URLs and examples, is
`docs/PLATFORMS.md`. Later the same day the agent was published to the Microsoft 365 and
Teams channel, approved for all users in the Microsoft 365 admin centre, and used from the
Microsoft 365 Copilot app to create a second article (AUD/USD markets piece).

Proven: the agent "Westpac IQ Author" in the bbulls developer environment took the RBA
test brief in the Copilot Studio Preview, drafted from the notes only, waited for approval,
called `create_article` (document in SharePoint, preview link, placeholder-image warning
passed through) and, on "publish it", `publish_article`; the article went live at
`/economics/2026/12/rba-holds-at-485-in-december` with the full theme. About 17 Copilot
credits for the whole conversation. What it took, beyond the plan below:

- A Dataverse-backed environment: the trial tenant's default environment had none and no
  capacity to add one; a free Power Apps Developer Plan environment solved it.
- Copilot Credits: the tenant had none, Azure pay-as-you-go was refused (new-tenant
  eligibility review), and the free one-month **Microsoft Copilot Studio (Trial)** from the
  Microsoft 365 marketplace supplied them (renews as paid on 8 January 2027 unless
  recurring billing is turned off).
- The MCP dialog was unavailable in that environment, so the service is attached as a
  Power Platform custom connector (`service/copilot-studio/mcp-connector.swagger.json`,
  steps in `service/README.md`), which needed two small server changes (GET 405,
  JSON-only Accept). Two connections with identical names made the first attempt bind to
  a bad key; the agent must point at a connection whose test returns 200.
- Not yet done from the list below: publishing the agent to Teams and the missing-data
  brief; the agent did ask for an optional image and date rather than inventing them.

- Create the agent "Westpac IQ Author" in the Power Platform environment. Instructions carry
  the house style (short paragraphs, Australian spelling, no invented figures, uppercase
  section labels) and the three section slugs and topic list.
- Add the article service as an action from its OpenAPI description (custom connector),
  authenticated with the service's key. Two actions: create-and-preview, publish.
- One topic: collect brief → draft → confirm → create-and-preview → show link → wait for
  "publish" → publish → show live link. Use generative orchestration so the author can
  converse freely.
- Publish the agent to Teams and the Microsoft 365 Copilot app; share with the demo users.
- Test with three briefs including one with missing data (the agent must ask, not invent).

Done when: a tester with no knowledge of the system publishes an article from Teams.

### Step 4: Parity for Claude and ChatGPT (0.5 day)

- Connect Claude Desktop to the service's MCP endpoint; reuse the `westpaciq-article` skill
  from the da.live POC, pointed at the service's two tools instead of raw HTML.
- Same for a ChatGPT Business workspace via custom MCP server, if a workspace is available.

### Step 5: Hardening, docs and demo script (1 day)

- Rate limit on the service (the 256 KB body cap exists); secrets in Key Vault; key rotation note.
- Carried over from step 2: the audit log (who, when, which document, which action) to
  Application Insights; author validation once author pages exist; the Azure Function
  App (or App Service) deployment of `service/`.
- Move the SharePoint connection from "Connect User" to "Connect Application"
  (`SETUP-GUIDE.md`, Part D) so the content pull does not expire with a user session.
- Extend `SETUP-GUIDE.md` with a Part H for the service and the agent; demo script with
  three prepared briefs; screenshots.

### Totals

| Scope | Effort | Calendar |
|---|---|---|
| Reduced demo: Copilot in Word with an article template + Step 1 listing | 2 days | 3 to 4 days (Copilot licence) |
| Full demo: Steps 0 to 3 | 5 days | about 2 weeks |
| Full demo plus Claude/ChatGPT parity and hardening: Steps 0 to 5 | 7 days | 2 to 3 weeks |

The calendar spread is almost all Step 0: licence assignment propagating, Power Platform
environment provisioning, and at Westpac the app registration and consent requests.

---

## 4. What changes at Westpac

- The Entra app registration and `Sites.Selected` grant are Westpac IT actions in their
  tenant, the same conversation as consenting to Adobe's content integration app. Raise
  both together.
- Copilot Studio agents live in Westpac's Power Platform environment and go through their
  Copilot governance (DLP policies, publishing approval). Budget a week for that.
- The service should run in Westpac's Azure, not Infosys's, because it holds a key that can
  publish to their site. Infrastructure as code (Bicep) from day one makes that hand-over a
  deployment, not a rebuild.
- The listing index and `article-list` block are plain Edge Delivery and move with the code
  repo.

---

## 5. Risks and open questions

| Risk | Mitigation |
|---|---|
| Copilot Studio's generated drafts drift from the house style or invent figures | Instructions require `[figure]` placeholders for missing data; the service rejects bodies containing them; the author sees the preview before publish. |
| Image sourcing | Start with uploaded or placeholder images; Firefly or a DAM lookup is a later action. |
| Query index latency | Index updates on publish; the service re-publishes the index explicitly, so listings refresh within the minute. |
| Secure (sign-in only) articles | Modelled as a metadata flag and a lock badge only; real gating is out of scope for the POC. |
| Westpac's content review process | The agent publishes to preview by default; make "publish to live" a separate action that can be limited to a reviewer role via the API key's scope. |
| Copilot Studio MCP support | The service exposes OpenAPI first, which Copilot Studio supports today; MCP is for Claude/ChatGPT. Re-check Copilot Studio's MCP connector when building. |

---

## 6. Reference: what already exists to build on

| Asset | Location |
|---|---|
| Word document vocabulary and generator | `content/lib/word.mjs`, `content/build-docs.mjs` |
| Converter check (what Adobe makes of a document) | `content/lib/docx-check.mjs` |
| Block shapes | `blocks/*/<name>.js` header comments; `test/fixtures/home.html`, `article.html` |
| Cards markup to reuse in `article-list` | `blocks/cards/cards.js` `renderCard` |
| Admin API, preview and publish, access config | `SETUP-GUIDE.md` Parts E, F; Appendix B |
| da.live POC research on assistants and MCP | `../westpaciq-dalive-poc/docs/03-mcp-capabilities.md` |
