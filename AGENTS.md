# AGENTS.md

Edge Delivery Services. Read a block first. Omissions are in the repo or known.

## Avoid
- `scripts/aem.js` is vendored. Never edit.
- Markup comes from the backend. `curl localhost:3000/x.plain.html` first.
- `buildAutoBlocks` rewrites content before your block runs.
- Authors omit and add cells. Decorate defensively.
- No build step; devDependencies only.
- Scope CSS to `.blockname`; `-wrapper`/`-container` are section classes.
- `fragment/fragment.js` is the only cross-block import. Otherwise use `/scripts/`.

## Outdated
- `fstab.yaml`, `helix-query.yaml`, `paths.json` are retired. Config lives at tools.aem.live.

## Remember
- `npx -y @adobe/aem-cli up`: local code, previewed content.
- Merging `main` ships code; content publishes separately.
- A PR without a `{branch}--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.page/{path}` link is rejected.
- All committed files are served. Use `.hlxignore`.
- Skills: `/plugin marketplace add adobe/skills`, then `aem-edge-delivery-services` (23 skills). For docs, search `site:www.aem.live <terms>`.

## This repo: Westpac IQ SharePoint POC
- Content is Word documents in SharePoint (`website/` folder of the bbulls tenant); `content/README.md` explains the document-to-block mapping and `node content/build-docs.mjs` generates the POC pages.
- Look and feel follows westpaciq.com.au, ported from `../westpaciq-dalive-poc`: tokens and shared pieces (`.wiq-chip`, `.wiq-meta`, `.wiq-byline`) in `styles/styles.css`, chip and meta markup from `scripts/article-utils.js`. Section styles (`lead`, `well`, `related`, `disclaimer`, `light`) are applied by `applySectionMetadata` in `scripts/scripts.js`, because this aem.js no longer reads `section-metadata`.
- Every block is the pipeline in `scripts/block-utils.js`: `extractData(block)` → `renderHTML(data)` (one template literal) → `hydrate()` → `block.replaceChildren`. Escape authored text with `escapeHtml`.
- `test/fixtures/home.html` and `article.html` are the worked examples of every block's authoring shape; `nav.plain.html` and `footer.plain.html` stand in for the `/nav` and `/footer` documents. Serve the folder statically (`python3 -m http.server 3002`) and open `/test/fixtures/home.html`.
- Setup and troubleshooting of the SharePoint connection: `docs/SETUP-GUIDE.md`.
- AI authoring (Copilot Studio agent, article service, self-updating listing): plan and estimates in `docs/AI-AUTHORING-PLAN.md`.
- Every platform in that chain (Copilot Studio, Power Platform connector, tunnel, service, Entra, Graph, SharePoint, Edge Delivery, admin centres) with URLs and examples: `docs/PLATFORMS.md`.
- Article service (brief JSON -> SharePoint document -> preview/publish; HTTP + OpenAPI + MCP): `service/README.md`, run with `node service/server.mjs`; secrets in `service/.env` (gitignored).
