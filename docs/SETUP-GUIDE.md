# Westpac IQ on AEM Edge Delivery Services — SharePoint Authoring Setup Guide

**Proof of concept:** author an article as a Word document in SharePoint, publish it through Adobe AEM Edge Delivery Services (EDS), no code change per article.

| | |
|---|---|
| **Audience** | Westpac web/platform team (already on Microsoft 365) and Infosys engineers reproducing the POC |
| **Status** | Verified end to end on 2026-11-30 against the values in [Appendix B](#appendix-b--url-and-id-reference-for-this-poc) |
| **Time to reproduce** | 60–90 minutes with the right admins in the room |
| **Reference run** | Tenant `bbulls`, org `ic-experience-transformation`, site `westpac-iq-sharepoint-poc` |

> **How to read this guide.** Values in `angle brackets` like `<tenant>` are yours to replace. Values shown literally (`bbulls`, `WestpacIQContent`, `ic-experience-transformation`, `westpac-iq-sharepoint-poc`) are the real values from the reference run; replace them with your own when you reproduce the setup. Nobody's personal email address appears in this guide; the three identities are referred to as `<adobe-id-admin>`, `<tenant-admin>@<tenant>.onmicrosoft.com` and `eds-content@<tenant>.onmicrosoft.com`.

---

## Contents

1. [Overview](#1-overview)
2. [Prerequisites](#2-prerequisites)
3. [Part A — SharePoint content source](#3-part-a--sharepoint-content-source)
4. [Part B — Code repository](#4-part-b--code-repository)
5. [Part C — Site configuration at tools.aem.live](#5-part-c--site-configuration-at-toolsaemlive)
6. [Part D — Register SharePoint with the AEM Content Integration](#6-part-d--register-sharepoint-with-the-aem-content-integration)
7. [Part E — First document and preview](#7-part-e--first-document-and-preview)
8. [Part F — Authors, testers, guests and publishing](#8-part-f--authors-testers-guests-and-publishing)
9. [Part G — Moving to the client's own tenant](#9-part-g--moving-to-the-clients-own-tenant)
10. [Troubleshooting and debugging](#10-troubleshooting-and-debugging)
11. [Appendix A — Getting a Microsoft 365 tenant if you have none](#appendix-a--getting-a-microsoft-365-tenant-if-you-have-none)
12. [Appendix B — URL and ID reference for this POC](#appendix-b--url-and-id-reference-for-this-poc)

---

## 1. Overview

### What the POC proves

- A content author with nothing but Word Online and a Chrome extension can create, preview and publish a web page.
- The web team owns the look and feel in one GitHub repository; authors never touch it.
- The content lives in the client's own SharePoint, under the client's own identity, security and retention controls.
- Swapping from the Infosys trial tenant to Westpac's tenant is a configuration change, not a rebuild ([Part G](#9-part-g--moving-to-the-clients-own-tenant)).

### How authoring flows

```mermaid
flowchart LR
    subgraph M365["Microsoft 365 (client tenant)"]
        A["Author edits<br/>index.docx in Word Online"] --> SP["SharePoint team site<br/>Documents / website / …"]
    end
    subgraph Adobe["Adobe EDS services"]
        ACI["AEM Content Integration<br/>(reads SharePoint via Graph)"] --> ADM["Admin service<br/>admin.hlx.page"]
        ADM --> PV["Preview<br/>*.aem.page"]
        ADM --> LV["Live<br/>*.aem.live"]
    end
    subgraph GH["GitHub"]
        REPO["Repo from aem-boilerplate<br/>blocks, styles, scripts"] --> CS["AEM Code Sync app"]
    end
    SP -. "registered content source" .-> ACI
    CS --> ADM
    SK["AEM Sidekick<br/>(Chrome extension)<br/>Preview / Publish"] --> ADM
    A -. "clicks" .-> SK
```

Text version of the same flow:

```
Word doc in SharePoint ──▶ AEM Content Integration ──▶ admin.hlx.page ──▶ https://main--<site>--<org>.aem.page  (preview)
                                                                       └──▶ https://main--<site>--<org>.aem.live  (live)
GitHub repo (blocks/CSS/JS) ──▶ AEM Code Sync ───────▶ admin.hlx.page
Author's Sidekick (Preview / Publish buttons) ───────▶ admin.hlx.page
```

### The three systems and who needs which role

| System | What lives there | Role needed | Why |
|---|---|---|---|
| **Microsoft 365 / SharePoint** | Team site, `website` folder, the `.docx` files | **Global admin** (once) | Grants tenant-wide consent to the two Adobe enterprise apps |
| | | **Site owner** | Creates the site and the `website` folder, adds members and guests |
| | | **Technical user** (`eds-content`) | Licensed, non-admin account whose grant Adobe uses to read the folder |
| **GitHub** | Repository created from `adobe/aem-boilerplate`; blocks, CSS, JS | Org owner or repo admin | Creates the repo and installs the AEM Code Sync app |
| **Adobe EDS admin/config service** (`tools.aem.live`, `admin.hlx.page`) | Site configuration: code source, content source, users/roles | **Adobe ID** that is admin of the org/site | Runs the setup wizard, edits access config, holds the admin token |
| **Authors** | — | Microsoft work account listed (or wildcard-matched) in the site's access config | Signs in to the Sidekick, previews, publishes |

> **The single most important lesson from the reference run:** the Sidekick signs authors in with **Microsoft** on a SharePoint-backed site, while the person who set the site up used an **Adobe ID**. Both identities must be in the site's user list, or every author sees *Account not authorized for this site*. Part C tells you to add them up front; [Section 10.1](#101-account-not-authorized-for-this-site-sidekick) explains the failure.

---

## 2. Prerequisites

### Accounts and roles

- [ ] **Microsoft 365 global admin** for the tenant that will hold the content. Needed once, for admin consent. In the reference run this was `<tenant-admin>@bbulls.onmicrosoft.com`.
- [ ] **A licensed technical user** for the Adobe grant, e.g. `eds-content@<tenant>.onmicrosoft.com`. Non-admin, with a SharePoint-capable licence, password that will not rotate (or a documented re-connect procedure, see [Section 6.6](#66-connect-the-user)).
- [ ] **SharePoint site owner** — the global admin is fine for a POC.
- [ ] **GitHub organisation** (or user) that can host a public repository and install the [AEM Code Sync](https://github.com/apps/aem-code-sync) GitHub app. Reference: `ic-experience-transformation`.
- [ ] **Adobe ID** that will own the EDS site configuration. Any Adobe ID works; it does not need an Adobe enterprise licence. Reference: `<adobe-id-admin>`.

### Tools

- [ ] **Google Chrome** (or Edge) with the [AEM Sidekick extension](https://chromewebstore.google.com/detail/aem-sidekick/igkmdomcgoebiipaifhmpfjhbjccggml).
- [ ] **GitHub CLI** (`gh`), authenticated to the GitHub org — optional, the web UI works too.
- [ ] **`curl`** or any HTTP client, for the Admin API checks.
- [ ] **Microsoft Graph PowerShell** (`Microsoft.Graph` module) — only if you hit the missing-enterprise-app problem in [Section 10.5](#105-enterprise-apps-missing-from-the-tenant-powershell-fix) or choose the Connect Application route in Part G.

### Naming decisions to make before you start

| Decision | Reference value | Notes |
|---|---|---|
| SharePoint site name / address | `Westpac IQ Content` → `/sites/WestpacIQContent` | Address is derived from the name; fix it before creating |
| Content root folder | `website` | Adobe's convention; everything under it becomes a URL path |
| GitHub org / repo | `ic-experience-transformation` / `westpac-iq-sharepoint-poc` | Becomes part of every preview and live URL |
| EDS org / site | same as GitHub org / repo | Keep them identical to avoid confusion; the wizard allows them to differ |
| Technical user | `eds-content` | Document the owner of its password |

---

## 3. Part A — SharePoint content source

**Who:** SharePoint admin or site owner. **Where:** `https://admin.microsoft.com/sharepoint` or `https://<tenant>.sharepoint.com`.

### 3.1 Create the team site

1. Open the SharePoint admin centre: `https://admin.microsoft.com/sharepoint` → **Sites** → **Active sites** → **Create**.
   > **Fresh-tenant gotcha:** if the global admin has no licence, SharePoint does not appear in the Microsoft 365 app launcher. The admin centre route above works regardless. Alternatively assign the admin a licence.
   >
   > ![App launcher with no SharePoint tile for an unlicensed admin](setup-images/02-app-launcher-no-sharepoint-unlicensed-admin.png)
2. Choose **Team site** (Standard team), *not* Communication site. A team site is group-connected, which makes membership and guest access straightforward.
   ![Select a template: Standard team highlighted](setup-images/03-sharepoint-team-site-template.webp)
3. Name the site and check the generated address. Reference: `Westpac IQ Content`, address `https://bbulls.sharepoint.com/sites/WestpacIQContent`, privacy **Private**.
   ![Give your site a name, address and privacy](setup-images/04-sharepoint-site-name-and-address.webp)
4. Add owners and members. Owner = the tenant admin; add the technical user `eds-content` as a **member** now so it can read the folder later.
   ![Add site owners and members](setup-images/05-sharepoint-add-owners-and-members.webp)
5. Wait for the site to appear in **Active sites**. It can take a minute; refresh.
   ![Active sites before the new site appears](setup-images/06-sharepoint-admin-active-sites-before.webp)
   ![Active sites after: Westpac IQ Content listed](setup-images/07-sharepoint-admin-active-sites-after.webp)

> **Expected result:** the team site home page opens at `https://<tenant>.sharepoint.com/sites/<SiteName>`.
>
> ![Team site home page](setup-images/08-team-site-home.webp)

### 3.2 Create the `website` root folder

1. Open **Documents** (the default library; its URL segment is `Shared Documents`).
   ![Empty Documents library](setup-images/09-documents-library-empty.webp)
2. **New → Folder**, name it `website`.
   ![Documents library with the website folder](setup-images/10-documents-library-website-folder.webp)

### 3.3 Record the canonical content URL

Open the `website` folder and copy the URL **from the address bar**, then strip any query string. It must look like this:

```
https://bbulls.sharepoint.com/sites/WestpacIQContent/Shared%20Documents/website
```

> **Canonical URL rule.** Never use a *Share* or *Copy link* URL (`.../:f:/s/...` or anything containing `?e=`). Adobe resolves the folder by its path; share links are not paths and the registration challenge will fail ([Section 10.7](#107-challenge-validation-fails)).

### 3.4 Technical user vs admin

| Option | Use for | Trade-off |
|---|---|---|
| Technical user (`eds-content`) | The Adobe "Connect User" grant | Grant survives staff changes; breaks if its password rotates |
| Tenant admin | Consent screens; fallback for the grant | Grant tied to a person; works for a POC |
| Application permissions (`Sites.Selected`) | Enterprise rollout | No user password at all; needs Graph calls — see [Part G](#9-part-g--moving-to-the-clients-own-tenant) |

---

## 4. Part B — Code repository

**Who:** GitHub org owner. **Where:** GitHub.

### 4.1 Create the repository from the boilerplate

Either click **Use this template** on [adobe/aem-boilerplate](https://github.com/adobe/aem-boilerplate), or:

```bash
gh repo create ic-experience-transformation/westpac-iq-sharepoint-poc --template adobe/aem-boilerplate --public --clone
```

Public is recommended by Adobe for the boilerplate flow; a private repo also works with Code Sync.

### 4.2 Install AEM Code Sync

1. Open `https://github.com/apps/aem-code-sync` → **Configure** (or `https://github.com/apps/aem-code-sync/installations/new`).
2. Choose the org, then **Only select repositories** → the new repo → **Install**.
3. If you run the tools.aem.live wizard (Part C) before this, the wizard itself reports *Started AEM Code Sync* once the app covers the repo.

> **Expected result:** this URL returns HTTP 200 within a minute of the install (replace org and site):
>
> ```bash
> curl -I https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.page/scripts/aem.js
> ```

### 4.3 What "Helix 5" changes mean

The current boilerplate is a Helix 5 project. Several files that older tutorials and blog posts tell you to commit are **retired**:

| Old (Helix 4) | Helix 5 (this POC) |
|---|---|
| `fstab.yaml` with the SharePoint URL | Content source is set in the site configuration at `tools.aem.live` |
| `helix-query.yaml` for indexes | Indexes live in the site configuration |
| `paths.json` for path mappings | Path mappings live in the site configuration |
| Register at `admin.hlx.page/register` with the **GitHub URL** | Register with **Org / Site** (Helix 5 fields) |

If a document tells you to "commit fstab.yaml", it is describing the old flow. Nothing in this guide requires editing the repository.

---

## 5. Part C — Site configuration at tools.aem.live

**Who:** the Adobe ID admin. **Where:** `https://tools.aem.live` → *AEM Configuration Setup* wizard (4 steps: Code, Content, Users, Finish).

1. **Code.** Org `ic-experience-transformation`, site `westpac-iq-sharepoint-poc`, code source = the GitHub repository URL. The wizard starts Code Sync if it has not run yet.
2. **Content.** The default is a Document Authoring (`content.da.live`) URL. Tick **Use a different content source** and paste the canonical SharePoint folder URL from [Section 3.3](#33-record-the-canonical-content-url).
   ![Wizard step 2: content source with the default DA URL and the "Use a different content source" checkbox](setup-images/11-wizard-step2-content-source.webp)
3. **Users.** Add the Adobe ID admin, **and** add the Microsoft identities that will author:
   - `<tenant-admin>@<tenant>.onmicrosoft.com` as **admin**
   - `*@<tenant>.onmicrosoft.com` (wildcard) as **publish**, or individual authors
   - any guest authors' emails as **publish** or **author**

   > **Do this now.** Authors sign in to the Sidekick with Microsoft. If only the Adobe ID is listed, every author is blocked with *Account not authorized for this site* and you will spend an hour in [Section 10.1](#101-account-not-authorized-for-this-site-sidekick).

   ![Wizard step 3: site users](setup-images/12-wizard-step3-site-users.webp)
4. **Finish.** Check the summary: Code shows the GitHub URL, Content shows **SharePoint** with your folder URL, Users lists everyone. Save.
   ![Wizard step 4: summary while saving](setup-images/13-wizard-step4-summary-saving.webp)

> **Expected result:** a *Your site is ready* page with *What we did* / *What's next*, a *manage content* link into SharePoint, and the two site URLs:
>
> | Environment | URL pattern | Reference |
> |---|---|---|
> | Preview | `https://main--<site>--<org>.aem.page/` | `https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.page/` |
> | Live | `https://main--<site>--<org>.aem.live/` | `https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.live/` |
>
> ![Your site is ready](setup-images/14-wizard-site-ready.webp)

The preview will return **404** for `/` until a document has been previewed (Part E). Code (`/scripts/aem.js`) should already return 200.

---

## 6. Part D — Register SharePoint with the AEM Content Integration

**Who:** Microsoft 365 global admin, with the technical user's credentials to hand. **Where:** `https://admin.hlx.page/register` (page title *AEM Service Setup*).

This step tells Adobe's content integration which tenant and folder to read, proves you control the folder, and establishes the grant it will read with.

### 6.1 Identify the project

1. Open `https://admin.hlx.page/register`. The form has two groups: *For Helix 4 projects: GitHub url* and *For Helix 5 projects: Org / Site*.
   ![AEM Service Setup form: Helix 4 GitHub URL vs Helix 5 Org/Site](setup-images/15-register-aem-service-setup-form.png)
2. Fill **only** the Helix 5 fields: Org `ic-experience-transformation`, Site `westpac-iq-sharepoint-poc`. Leave the GitHub URL blank.
   ![Register page after entering org and site, with the sign-in button](setup-images/16-register-org-site-sign-in.png)

### 6.2 Sign in and consent (registration app)

3. Click sign in, choose **Microsoft**, and pick the **tenant admin** account.
   ![Microsoft: pick an account](setup-images/17-microsoft-pick-an-account.webp)
4. Accept the consent screen **AEM Content Integration Registration**. *Unverified publisher* is normal for this app. Scopes: basic profile, full file access, maintain access. Leave **Consent on behalf of your organization** unticked for this first consent.
   ![Consent: AEM Content Integration Registration](setup-images/18-consent-aem-content-integration-registration.png)

> **Expected result:** the page shows `helix5`, your content URL, a `contentBusId`, your `tenantId`, and a **Registration** section.

### 6.3 Prove you control the folder (challenge file)

5. The Registration section asks for a file at `.helix/registration-challenge.txt` inside the content root, containing the GUID it shows. Click **Download** to get the file.
   ![Registration: challenge path, GUID, Validate and Download](setup-images/19-register-challenge-file-validate.png)
6. In SharePoint, open the `website` folder, create a folder named `.helix`, and upload `registration-challenge.txt` into it.
   ![The website folder, where .helix goes](setup-images/20-sharepoint-website-folder-empty.webp)
7. Back on the register page click **Validate**.

> **Expected result:** validation passes and two options appear: **Connect User** and **Connect Application**.
>
> ![Registration: Connect User vs Connect Application](setup-images/21-register-connect-user-vs-application.png)

### 6.4 Choose how Adobe will read the folder

| | Connect User (delegated) | Connect Application (app permissions) |
|---|---|---|
| Identity | A technical user you sign in as | The *AEM Content Integration* enterprise app |
| Scope | Everything that user can see | Only the sites you grant via `Sites.Selected` |
| Breaks when | That user's password changes or account is disabled | Never on a password; only if the grant is revoked |
| Extra work | None | Graph/PowerShell calls to assign `Sites.Selected` and grant the site |
| Adobe's recommendation | POCs | Enterprise ([docs](https://www.aem.live/docs/setup-customer-sharepoint)) |
| Used in reference run | **Yes** | No — summarised in [Part G](#9-part-g--moving-to-the-clients-own-tenant) |

### 6.5 Connect User and the admin-approval loop

8. Click **Connect User** and sign in as the technical user `eds-content@<tenant>.onmicrosoft.com`.
9. You will very likely see **Need admin approval** — *AEM Content Integration (adobe.com) needs permission … only an admin can grant*. This is expected the first time an enterprise app is used in a tenant.
   ![Microsoft: Need admin approval](setup-images/22-microsoft-need-admin-approval.webp)
10. Click **Have an admin account? Sign in with that account**, sign in as the tenant admin, and this time **tick Consent on behalf of your organization**, then **Accept**.

### 6.6 Connect the user

> **Expected result:** the Registration section shows *connected*: the user, the scopes `Files.ReadWrite.All, openid, profile, Sites.ReadWrite.All, Sites.Selected, User.Read, email`, `canRead: ok`, and a **disconnect** button.
>
> ![Registration connected: user, scopes, canRead ok](setup-images/23-register-connected-scopes-canread.webp)

Because the admin signed in last in step 10, the grant is now tied to the **admin**. For anything beyond a demo, click **disconnect**, then **Connect User** again as `eds-content`; with org-wide consent in place it will no longer ask for approval. Adobe's note on this: changing the connected user's password invalidates the grant, and the fix is disconnect + connect again ([docs](https://www.aem.live/docs/setup-customer-sharepoint-user)).

---

## 7. Part E — First document and preview

**Who:** any author. **Where:** SharePoint, Word Online, Sidekick.

### 7.1 Document structure

Create `index.docx` in the `website` folder (next to `.helix`). `index` becomes the site's `/` page; `about.docx` would become `/about`.

A good first document:

```
Heading 1:  Westpac IQ                          ← becomes <h1> and the default title
Paragraph:  Intro copy …
Heading 2:  How this works                       ← becomes <h2>
Paragraph:  More copy …

Table, 2 columns, first row merged into one cell:
┌──────────────────────────────────────────┐
│ Metadata                                 │   ← block name
├─────────────┬────────────────────────────┤
│ Title       │ Westpac IQ                 │   ← <title>
│ Description │ One-sentence summary …     │   ← <meta name="description">
└─────────────┴────────────────────────────┘
```

- Word headings map to HTML headings; sections are separated with a line of three hyphens (`---`).
- Any table whose first row is a single cell is a **block**; `Metadata` is the built-in block for page metadata (`Title`, `Description`, `Image`, …). Reference: [aem.live/docs/metadata](https://www.aem.live/docs/metadata) and [aem.live/docs/authoring](https://www.aem.live/docs/authoring).
- A ready-made copy of the reference document is in this repository at `content/index.docx` (generated with the npm `docx` package).

![Documents root showing website](setup-images/24-documents-root-website-folder.webp)
![Inside website: index.docx next to .helix](setup-images/25-website-folder-index-docx-and-helix.webp)

### 7.2 Preview with the Sidekick

1. Open `index.docx` in Word Online in Chrome with the Sidekick installed.
2. The Sidekick bar appears at the top. On a SharePoint project it signs in with **Microsoft**: click *Sign in*, pick your work account, accept **AEM Content Integration Admin API** (basic profile + maintain access).
   ![Word Online with the Sidekick bar: Sign in to continue](setup-images/26-word-online-sidekick-sign-in-to-continue.png)
   ![Consent: AEM Content Integration Admin API](setup-images/27-consent-aem-content-integration-admin-api.png)
3. Click **Preview**. The preview page opens in a new tab.

If you see *Account not authorized for this site*, your Microsoft account is not in the site's user list — go to [Section 10.1](#101-account-not-authorized-for-this-site-sidekick).

### 7.3 Preview with the Admin API (no browser needed)

Useful for CI, scripting, or when the Sidekick is being difficult. You need an admin token (how to get one: [Section 10.8](#108-401-from-the-admin-api-token-expired)).

```bash
TOKEN='<auth_token cookie value>'
curl -s -X POST -H "x-auth-token: $TOKEN" \
  https://admin.hlx.page/preview/ic-experience-transformation/westpac-iq-sharepoint-poc/main/
```

The path after `main/` is the page path; an empty path or `/` is `index`. Add `/about` to preview `about.docx`.

> **Expected result:** JSON with `preview.status: 200`, a `preview.url` on `aem.page`, and `sourceLocation` beginning `onedrive:/drives/…` (SharePoint is exposed through the OneDrive/Graph drive API, so this is correct).

### 7.4 What a good result looks like

Open `https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.page/` and view source:

- `<title>Westpac IQ</title>` from the Metadata table
- `<meta name="description" …>` from the Metadata table
- `<h1>Westpac IQ</h1>` and `<h2>How this works</h2>` from the headings

![Rendered preview page: Westpac IQ heading and "How this works"](setup-images/40-preview-rendered.jpg)

---

## 8. Part F — Authors, testers, guests and publishing

### 8.1 Two lists to keep in sync

Access is controlled in two places. A person needs both.

| Where | Controls | Who manages it |
|---|---|---|
| SharePoint site membership / folder sharing | Can they open and edit the Word documents? | Site owner |
| EDS site access config (`tools.aem.live` → Admin Tools → User Admin, or the config API) | Can they preview / publish in the Sidekick? | Adobe ID admin (or any EDS `admin` user) |

### 8.2 Adding people

| Person | SharePoint | EDS role |
|---|---|---|
| Internal tester (same tenant) | Create user + assign licence; add as site member | Covered by `*@<tenant>.onmicrosoft.com` → `publish`, or add individually |
| External tester (e.g. Westpac staff during the POC) | Add as **guest** to the site or share the `website` folder with edit rights; they edit in Word Online | Add their email as `publish` or `author`; a tenant wildcard does **not** cover guests' own domains |
| Web developer | Optional | `develop` (author + code write) |
| Platform owner | Site owner | `admin` or `config_admin` |

> **Test a guest end to end before demo day.** Guest redemption, conditional-access policies and the Sidekick's Microsoft sign-in all interact; find out on a quiet day.

### 8.3 EDS roles

From [aem.live/docs/authentication-setup-authoring](https://www.aem.live/docs/authentication-setup-authoring):

| Role | Can |
|---|---|
| `admin` | Everything |
| `config_admin` | `publish` + read/write the site configuration |
| `publish` | `author` + write/delete live, list live |
| `author` | Preview read/write/delete, code read, edit, logs, jobs, snapshots; **no live** |
| `develop` | `author` + code write/delete |
| `basic_publish` | `basic_author` + live write/delete |
| `basic_author` | Minimal preview + cache + index permissions |
| `config` | Read redacted config only |

Wildcards (`*@domain`) are allowed. `requireAuth: auto` (default) starts enforcing authentication as soon as any role mapping exists.

### 8.4 Editing access with the config API

The User Admin UI at tools.aem.live works once the Sidekick is signed in with an authorised account. Until then, the API is the reliable way (token: [Section 10.8](#108-401-from-the-admin-api-token-expired)):

```bash
# read
curl -s -H "x-auth-token: $TOKEN" \
  https://admin.hlx.page/config/ic-experience-transformation/sites/westpac-iq-sharepoint-poc/access/admin.json
```

```bash
# write — POST replaces the WHOLE object, so always send the complete mapping
curl -s -X POST -H "x-auth-token: $TOKEN" -H "content-type: application/json" \
  https://admin.hlx.page/config/ic-experience-transformation/sites/westpac-iq-sharepoint-poc/access/admin.json \
  -d '{
    "role": {
      "admin":   ["<adobe-id-admin>", "<tenant-admin>@bbulls.onmicrosoft.com"],
      "publish": ["*@bbulls.onmicrosoft.com"]
    },
    "requireAuth": "auto"
  }'
```

That body is the final state of the reference run.

### 8.5 Publishing to live

- **Sidekick:** open the preview page → **Publish**. The page goes to `https://main--<site>--<org>.aem.live/<path>`.
- **Admin API:** `POST https://admin.hlx.page/live/<org>/<site>/main/<path>` with `x-auth-token`.
- Requires the `publish` role or higher. `author` can preview but not publish — useful for drafts and review.

---

## 9. Part G — Moving to the client's own tenant

The code repository, blocks and styles do not change. Helix 5 allows **one content source per site**, so this is a swap, not an addition.

1. **Client side (SharePoint owner):** create a team site and a `website` folder exactly as in Part A. Record the canonical URL.
2. **Adobe ID admin:** change the content source URL in the site configuration (tools.aem.live Site Admin, or re-run the wizard for the same org/site).
3. **Client global admin:** register at `https://admin.hlx.page/register` with the Helix 5 org/site, consent, upload the challenge file, validate (Part D). Choose the grant:
   - **Connect User** with a client-owned technical user — quickest, same caveats as [Section 6.4](#64-choose-how-adobe-will-read-the-folder).
   - **Connect Application** — what a bank's IT will usually prefer. In outline (full detail and exact Graph calls: [aem.live/docs/setup-customer-sharepoint](https://www.aem.live/docs/setup-customer-sharepoint)):
     1. Create the *AEM Content Integration* enterprise app (`appId 83ab2922-5f11-4e4d-96f3-d1e0ff152856`) in Entra ID if it is not there yet (`New-MgServicePrincipal`, see [Section 10.5](#105-enterprise-apps-missing-from-the-tenant-powershell-fix)).
     2. Assign it the Microsoft Graph application role **`Sites.Selected`**.
     3. Look up the site ID (`GET /sites/<tenant>.sharepoint.com:/sites/<SiteName>`) and grant the app **write** on that site (`POST /sites/{siteId}/permissions`).
     4. Click **Connect Application**; expect `canRead: ok`.

     Result: Adobe can read exactly one SharePoint site, with no user password involved.
4. **Content:** copy the `.docx` files (and any images) from the POC folder into the client folder.
5. **Access config:** replace `*@bbulls.onmicrosoft.com` with the client's domain wildcard or named authors ([Section 8.4](#84-editing-access-with-the-config-api)).
6. **Re-preview and publish** every page (Sidekick, or the Admin API in a loop). Pages are not carried over automatically because the source location changed.
7. Optionally **disconnect** the old tenant's grant on `admin.hlx.page/register` and delete the trial site.

---

## 10. Troubleshooting and debugging

### Symptom → cause → fix

| # | Symptom | Likely cause | Fix |
|---|---|---|---|
| 10.1 | Sidekick: **Account not authorized for this site** | Sidekick signed in with Microsoft; site user list only has the Adobe ID | Add Microsoft identities / domain wildcard to access config via API |
| 10.2 | tools.aem.live User Admin: **Failed to load users** | Admin Tools reuse the Sidekick's login for the org; that login is not an EDS admin | Fix 10.1 first, or use the config API with an Adobe-ID token |
| 10.3 | Sign out / sign in keeps auto-completing with the wrong account | Adobe IMS + `login.microsoftonline.com` cookies | Use `?selectAccount=true` endpoints; clearing cookies alone is not enough |
| 10.4 | Microsoft: **Need admin approval** | First use of an Adobe enterprise app in the tenant | Admin signs in, ticks *Consent on behalf of your organization* |
| 10.5 | Approval still fails for the admin, or **Unable to validate access** | Enterprise apps not present in the tenant | Create service principals with PowerShell |
| 10.6 | **Unable to validate access** after Connect Application | `Sites.Selected` not assigned or site not granted | Follow the Graph steps in Part G |
| 10.7 | Challenge **Validate** fails | Wrong folder, share link instead of canonical URL, file not in `.helix/` | Fix the URL in site config; re-upload the file |
| 10.8 | Admin API returns **401** | Token expired (24 h) or wrong provider | New token from `/auth/adobe?selectAccount=true` |
| 10.9 | Preview URL **404** | Page never previewed (content) or Code Sync not running (code) | Test `/scripts/aem.js`; POST `/preview/...` |
| 10.10 | Need to know what Adobe thinks the state of a page is | — | `GET /status/{org}/{site}/main/{path}` |
| 10.11 | Need request-level detail | — | Admin Tools → Log Viewer |

### 10.1 "Account not authorized for this site" (Sidekick)

**What happened in the reference run.** The site was set up by the Adobe ID, so the access config contained only `<adobe-id-admin>`. The Sidekick, on a SharePoint-backed project, **forces Microsoft sign-in** (Google for Drive-backed projects). It signed in as the tenant admin, consented to *AEM Content Integration Admin API*, then showed the error because that Microsoft identity was not in the list.

![Sidekick: Account not authorized for this site](setup-images/28-sidekick-account-not-authorized.png)

**Fix.** Add the Microsoft identities to the access config. The UI route (User Admin) is blocked by the same problem (10.2), so use the API:

1. Get an Adobe-ID admin token ([10.8](#108-401-from-the-admin-api-token-expired)).
2. `GET …/access/admin.json`, add the Microsoft admin to `admin` and a wildcard to `publish`, `POST` the full object back ([8.4](#84-editing-access-with-the-config-api)).
3. Reload Word Online; the Sidekick's existing Microsoft login is now authorised. No re-login needed.

**Prevention.** Add the Microsoft identities in the wizard's Users step (Part C).

### 10.2 "Failed to load users" in Admin Tools

tools.aem.live Admin Tools (User Admin, Site Admin, Bulk Operations, Log Viewer, …) do not have their own login. They borrow the **Sidekick's** login per organisation; the Site Admin page says so: *Make sure you are logged into sidekick on a project of the Organization selected*. If the Sidekick is signed in as a Microsoft account that is not an EDS admin, User Admin shows 0 users, then *Failed to load users*, and the Projects dialog shows the org signed in as that Microsoft account.

![Admin Tools grid](setup-images/29-tools-aem-live-admin-tools-grid.webp)
![User Admin: 0 users](setup-images/31-user-admin-zero-users.webp)
![User Admin: Failed to load users](setup-images/32-user-admin-failed-to-load-users.webp)
![Projects dialog: org signed in as the Microsoft account](setup-images/34-projects-dialog-signed-in-microsoft-2.png)
![Site Admin hint about Sidekick login](setup-images/36-site-admin-sidekick-login-hint.webp)

**Fix.** Either resolve 10.1 (then the Microsoft login is an admin and the tools work), or do the user edit through the config API.

### 10.3 Auto sign-in loops and cookie clearing

Signing out of the Sidekick and back in kept auto-completing with the Microsoft account because Adobe IMS and `login.microsoftonline.com` both had live sessions. Clearing site data for `adobe.com`, `adobelogin.com`, `hlx.page` and `microsoftonline.com` only produced a fresh Microsoft prompt, because on a SharePoint project Microsoft *is* the Sidekick's provider.

![Chrome site data list used for cookie clearing](setup-images/37-chrome-site-data-cookie-clearing.png)
![Sidekick Microsoft sign-in prompt](setup-images/38-sidekick-microsoft-sign-in-prompt.webp)

**What actually works.** Stop trying to make the Sidekick use the Adobe ID. Get the Adobe-ID token directly from the admin service and use the API ([10.8](#108-401-from-the-admin-api-token-expired)). `https://admin.hlx.page/login` lists every provider endpoint (`/auth/google`, `/auth/microsoft`, `/auth/adobe`), each with a `?selectAccount=true` variant that forces the account picker.

### 10.4 "Need admin approval"

Expected the first time any user in a tenant signs in to an Adobe enterprise app (*AEM Content Integration* or *… Registration*). Click *Have an admin account? Sign in with that account*, sign in as a global admin, tick **Consent on behalf of your organization**, Accept. Then redo the step as the intended user ([6.5](#65-connect-user-and-the-admin-approval-loop)).

### 10.5 Enterprise apps missing from the tenant (PowerShell fix)

Adobe's enterprise apps are created in a tenant on first sign-in. If that never completes you can get *needs approval* even for an admin, or *Unable to validate access*. Create the service principals explicitly (documented at [aem.live/docs/setup-customer-sharepoint-user](https://www.aem.live/docs/setup-customer-sharepoint-user)):

```powershell
Connect-MgGraph -Scopes "Application.ReadWrite.All"
# AEM Content Integration Registration (used only during registration)
New-MgServicePrincipal -AppId e34c45c4-0919-43e1-9436-448ad8e81552 -Tags WindowsAzureActiveDirectoryIntegratedApp
# AEM Content Integration (holds the Sites.Selected permission)
New-MgServicePrincipal -AppId 83ab2922-5f11-4e4d-96f3-d1e0ff152856 -Tags WindowsAzureActiveDirectoryIntegratedApp
```

Then return to `admin.hlx.page/register` and repeat the sign-in; admin consent is still required afterwards.

### 10.6 "Unable to validate access" after Connect Application

The app exists but cannot read the site. Check, in order: the `Sites.Selected` app role is assigned to the *AEM Content Integration* service principal; the site permission grant (`POST /sites/{siteId}/permissions`, role `write`) targets the right site ID; the content URL in the site config is the canonical folder URL. Exact calls: [aem.live/docs/setup-customer-sharepoint](https://www.aem.live/docs/setup-customer-sharepoint).

### 10.7 Challenge validation fails

- The file must be at `<content root>/.helix/registration-challenge.txt` — inside `website`, not at the library root.
- The content URL in the site config must be the canonical path (`…/Shared%20Documents/website`), not a share link.
- The signed-in registration user must be able to read the folder (site member or owner).
- SharePoint can take a few seconds to index a new folder; wait and click **Validate** again.

### 10.8 401 from the Admin API (token expired)

Admin tokens live **24 hours**. To get a fresh Adobe-ID token:

1. Open `https://admin.hlx.page/auth/adobe?selectAccount=true` and sign in with the Adobe ID admin. (`/auth/microsoft?selectAccount=true` and `/auth/google?selectAccount=true` exist for the other providers.)
   ![Adobe sign-in from /auth/adobe](setup-images/39-adobe-sign-in-auth-adobe.webp)
2. Read the `auth_token` cookie for `admin.hlx.page`:
   - Safari: Develop → Show Web Inspector → Storage → Cookies → admin.hlx.page
   - Chrome: DevTools → Application → Cookies → `https://admin.hlx.page`
3. Use it as the `x-auth-token` header. Confirm with `GET https://admin.hlx.page/profile` (returns your email and the current org/site roles).

Never paste the token into a document, ticket or chat; it is a bearer credential for everything the account can do.

### 10.9 Preview 404 vs 200

| Check | 200 means | 404 means |
|---|---|---|
| `https://main--<site>--<org>.aem.page/scripts/aem.js` | Code Sync is working | Code Sync app not installed on the repo, or org/site/code source mismatch in the site config |
| `https://main--<site>--<org>.aem.page/` | `index.docx` has been previewed | Document never previewed, or named something other than `index`, or in the wrong folder |

If code is 200 and content is 404, `POST /preview/<org>/<site>/main/` ([7.3](#73-preview-with-the-admin-api-no-browser-needed)) and read the error in the JSON.

### 10.10 Reading the status endpoint

```bash
curl -s -H "x-auth-token: $TOKEN" \
  https://admin.hlx.page/status/ic-experience-transformation/westpac-iq-sharepoint-poc/main/
```

The JSON has `preview` and `live` objects, each with `status` (200 published there, 404 not), `lastModified`, `url` and, for preview, `sourceLocation` pointing at the SharePoint item. `edit.url` is a deep link to the document. Compare `preview.lastModified` to the document's modified time to see whether a re-preview is needed.

### 10.11 Log Viewer

`https://tools.aem.live` → Admin Tools → **Log Viewer**. Pick the org/site and a time window; every preview, publish, code sync and content fetch is logged with its HTTP status. It needs the same Sidekick-borrowed login as the other Admin Tools ([10.2](#102-failed-to-load-users-in-admin-tools)).

---

## Appendix A — Getting a Microsoft 365 tenant if you have none

Westpac does not need this. It is for Infosys engineers rehearsing the POC, or clients without SharePoint.

1. Sign up for a **Microsoft 365 Business Basic** 30-day trial. A payment card is required and the trial **converts to paid automatically**: AU$10.50 per user per month ex GST at the time of writing; cancel before day 30 if you do not want that. (The Microsoft 365 Developer Program E5 sandbox is no longer freely available; it requires a Visual Studio Professional/Enterprise subscription or partner status.)
2. Choose the tenant name carefully. It becomes `<name>.onmicrosoft.com` and `<name>.sharepoint.com` and **cannot be changed**. Reference: `bbulls`.
3. The trial includes 25 seats. The first user is the global admin.
   ![Billing: Business Basic trial, 1 of 25 licences](setup-images/01-m365-billing-business-basic-trial.webp)
4. **Assign the admin a licence** (or accept that SharePoint will not appear in the app launcher and use the admin centre, [Section 3.1](#31-create-the-team-site)).
5. Create the technical user `eds-content@<name>.onmicrosoft.com`, assign a licence, no admin roles, and store its password where the team can find it.
6. Continue at [Part A](#3-part-a--sharepoint-content-source).

---

## Appendix B — URL and ID reference for this POC

| Item | Value |
|---|---|
| Microsoft 365 tenant | `bbulls` (`bbulls.onmicrosoft.com`, `bbulls.sharepoint.com`) |
| SharePoint site | `https://bbulls.sharepoint.com/sites/WestpacIQContent` |
| Content source (canonical) | `https://bbulls.sharepoint.com/sites/WestpacIQContent/Shared%20Documents/website` |
| Challenge file | `…/website/.helix/registration-challenge.txt` |
| GitHub repository | `https://github.com/ic-experience-transformation/westpac-iq-sharepoint-poc` |
| Boilerplate template | `https://github.com/adobe/aem-boilerplate` |
| AEM Code Sync app | `https://github.com/apps/aem-code-sync` |
| EDS org / site | `ic-experience-transformation` / `westpac-iq-sharepoint-poc` |
| Preview | `https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.page/` |
| Live | `https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.live/` |
| Code smoke test | `https://main--westpac-iq-sharepoint-poc--ic-experience-transformation.aem.page/scripts/aem.js` |
| Site configuration wizard / Admin Tools | `https://tools.aem.live` |
| SharePoint registration | `https://admin.hlx.page/register` |
| Admin login endpoints | `https://admin.hlx.page/login` → `/auth/adobe`, `/auth/microsoft`, `/auth/google` (`?selectAccount=true`) |
| Admin profile | `https://admin.hlx.page/profile` |
| Access config | `https://admin.hlx.page/config/ic-experience-transformation/sites/westpac-iq-sharepoint-poc/access/admin.json` |
| Preview API | `POST https://admin.hlx.page/preview/ic-experience-transformation/westpac-iq-sharepoint-poc/main/<path>` |
| Live API | `POST https://admin.hlx.page/live/ic-experience-transformation/westpac-iq-sharepoint-poc/main/<path>` |
| Status API | `GET https://admin.hlx.page/status/ic-experience-transformation/westpac-iq-sharepoint-poc/main/<path>` |
| Sidekick extension | `https://chromewebstore.google.com/detail/aem-sidekick/igkmdomcgoebiipaifhmpfjhbjccggml` |
| Enterprise app: AEM Content Integration Registration | `e34c45c4-0919-43e1-9436-448ad8e81552` |
| Enterprise app: AEM Content Integration | `83ab2922-5f11-4e4d-96f3-d1e0ff152856` |
| Identities (placeholders) | `<adobe-id-admin>` · `<tenant-admin>@bbulls.onmicrosoft.com` · `eds-content@bbulls.onmicrosoft.com` |
| Adobe docs | [SharePoint, delegated user](https://www.aem.live/docs/setup-customer-sharepoint-user) · [SharePoint, application / Sites.Selected](https://www.aem.live/docs/setup-customer-sharepoint) · [Authentication & roles](https://www.aem.live/docs/authentication-setup-authoring) · [Page metadata](https://www.aem.live/docs/metadata) · [Authoring](https://www.aem.live/docs/authoring) · [Sidekick](https://www.aem.live/docs/sidekick) · [Developer tutorial](https://www.aem.live/developer/tutorial) |

*Screenshots in `docs/setup-images/` were captured during the reference run on 2026-11-30. Some show the operator's name; they are for internal use.*
