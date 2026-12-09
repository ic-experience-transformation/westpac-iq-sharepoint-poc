/**
 * Microsoft Graph client for writing documents into the SharePoint content
 * folder. Uses the client-credentials flow with an Entra app registration that
 * holds the `Sites.Selected` application permission and has been granted
 * write on the Westpac IQ Content site (docs/AI-AUTHORING-PLAN.md, step 0).
 */

const GRAPH = 'https://graph.microsoft.com/v1.0';

export class GraphClient {
  #settings;

  #token = null;

  #tokenExpires = 0;

  #siteId = null;

  constructor(settings) {
    this.#settings = settings;
  }

  /** An app-only access token, cached until a minute before it expires. */
  async accessToken() {
    if (this.#token && Date.now() < this.#tokenExpires - 60_000) return this.#token;
    const { tenantId, clientId, clientSecret } = this.#settings;
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    });
    const response = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    const json = await response.json();
    if (!response.ok) throw new Error(`graph: token request failed: ${json.error_description || response.status}`);
    this.#token = json.access_token;
    this.#tokenExpires = Date.now() + json.expires_in * 1000;
    return this.#token;
  }

  async #request(method, url, { headers = {}, body } = {}) {
    const response = await fetch(url.startsWith('http') ? url : `${GRAPH}${url}`, {
      method,
      headers: { authorization: `Bearer ${await this.accessToken()}`, ...headers },
      body,
    });
    if (response.status === 204) return null;
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = json.error?.message || response.statusText;
      const error = new Error(`graph: ${method} ${url} failed (${response.status}): ${message}`);
      // Callers decide by status and Graph's error code, never by matching the message.
      error.status = response.status;
      error.code = json.error?.code;
      throw error;
    }
    return json;
  }

  /** The site id for "host:/sites/Name", resolved once. */
  async siteId() {
    if (this.#siteId) return this.#siteId;
    const { host, sitePath } = this.#settings;
    const site = await this.#request('GET', `/sites/${host}:${sitePath}`);
    this.#siteId = site.id;
    return this.#siteId;
  }

  /**
   * Make sure every folder in `folderPath` (relative to the drive root) exists.
   * Graph's simple upload does not create parents, so this walks the path and
   * creates what is missing; existing folders are left alone.
   */
  async ensureFolder(folderPath) {
    const siteId = await this.siteId();
    const segments = folderPath.split('/').filter(Boolean);
    let parent = 'root';
    for (const segment of segments) {
      // Each folder is created inside the one before it, so the walk has to be
      // sequential: the next request needs the id the previous one returned.
      // eslint-disable-next-line no-await-in-loop
      const folder = await this.#createOrFindFolder(siteId, parent, segment);
      parent = folder.id;
    }
    return parent;
  }

  /** Create `name` under `parentId`; when it already exists (409), look it up instead. */
  async #createOrFindFolder(siteId, parentId, name) {
    try {
      return await this.#request('POST', `/sites/${siteId}/drive/items/${parentId}/children`, {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          folder: {},
          '@microsoft.graph.conflictBehavior': 'fail',
        }),
      });
    } catch (error) {
      if (error.status !== 409) throw error;
      return this.#request('GET', `/sites/${siteId}/drive/items/${parentId}:/${encodeURIComponent(name)}`);
    }
  }

  /**
   * Upload (or replace) a file at `filePath` relative to the drive root, for
   * example `website/economics/2026/12/slug.docx`. Returns Graph's drive item,
   * whose `webUrl` opens the document in SharePoint.
   */
  async uploadFile(filePath, bytes, contentType) {
    const siteId = await this.siteId();
    const folder = filePath.split('/').slice(0, -1).join('/');
    if (folder) await this.ensureFolder(folder);
    const encoded = filePath.split('/').map(encodeURIComponent).join('/');
    return this.#request('PUT', `/sites/${siteId}/drive/root:/${encoded}:/content`, {
      headers: { 'content-type': contentType },
      body: bytes,
    });
  }
}
