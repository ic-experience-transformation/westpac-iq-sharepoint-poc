# Content: the Word documents behind the POC pages

Edge Delivery reads each page from a Word document in the SharePoint folder
`website/`. These documents can be written by hand in Word, following the block
tables shown in `test/fixtures/*.html`, or generated from this folder:

```bash
node content/build-docs.mjs
```

That writes to `content/out/`:

| File | SharePoint location (inside `website/`) | Page |
|---|---|---|
| `nav.docx` | `nav.docx` | header: brand, section links, tools, utility strip |
| `footer.docx` | `footer.docx` | footer: link columns, social row, legal |
| `index.docx` | `index.docx` | home page |
| `economics.docx`, `markets.docx`, `thought-leadership.docx` | same names | section listing pages, filled from the query index |
| `economics/2026/12/aus-cotality-dwelling-prices-november-2026.docx` | same path (create the folders) | one article |

Upload them to SharePoint, then preview each one with the sidekick, or with the
Admin API (`POST https://admin.hlx.page/preview/{org}/{site}/main/{path}` with an
`x-auth-token`). Preview `nav` and `footer` before `index`, since every page loads them.

## How the documents map to blocks

- A table whose first row is a block name (`Hero Article`, `Cards (supporting)`,
  `Topics`, `Article Header`, `Subscribe CTA`) becomes that block; each following
  table row is one authored row, each cell one authored cell. The row and cell
  order each block expects is documented at the top of `blocks/<name>/<name>.js`.
- A horizontal rule (Word's `---`) ends a section. A `Section Metadata` table at
  the end of a section gives it a style: `lead`, `well`, `related`, `disclaimer`.
- The `Metadata` table at the end of the page sets the title, description and,
  for articles, `Template`, `Section`, `Author`, `Author Role`, `Published` (ISO date),
  `Read Time`, `Topics` and `Secure`. Those rows also feed the site's query index.
- An `Article List` table reads the query index at render time (`section`, `topic`,
  `limit`, `skip`, `exclude | current`), so the "Latest articles" sections on the home
  and section pages update themselves when an article is published. The index
  definition lives in the site config (`content/query.yaml` via the Admin API); the
  indexer writes `query-index.xlsx` into the `website` folder, and that sheet is
  previewed and published like a page.
- `:westpac-w:`, `:search:` and `:linkedin:` in text become the icons in `icons/`.
- Links are written against the preview host; Edge Delivery makes them relative.
- An italic link renders as an outlined button, a bold link as a filled one.

`content/lib/word.mjs` is the small vocabulary the generator uses (`block`,
`para`, `link`, `image`, `bullets`, `sectionBreak`, `metadata`).
`content/lib/docx-check.mjs <file.docx>` prints what Adobe's converter makes of
a document, which is the quickest way to check a table shape before uploading.

Images in `content/images/` are placeholders from picsum.photos.
