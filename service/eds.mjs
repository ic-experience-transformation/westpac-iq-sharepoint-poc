/**
 * Edge Delivery Admin API client: preview and publish by path, with the site
 * API key (role publish). Paths are the page paths, without extension.
 */

const ADMIN = 'https://admin.hlx.page';

export class EdsClient {
  #settings;

  constructor(settings) {
    this.#settings = settings;
  }

  #url(action, pagePath) {
    const { org, site } = this.#settings;
    return `${ADMIN}/${action}/${org}/${site}/main${pagePath}`;
  }

  async #post(action, pagePath) {
    const response = await fetch(this.#url(action, pagePath), {
      method: 'POST',
      headers: { authorization: `token ${this.#settings.apiKey}` },
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = response.headers.get('x-error') || response.statusText;
      throw new Error(`edge delivery: ${action} ${pagePath} failed (${response.status}): ${detail}`);
    }
    return json;
  }

  /** Render the page from its source document onto the preview host. */
  async preview(pagePath) {
    const result = await this.#post('preview', pagePath);
    return { url: `${this.#settings.previewHost}${pagePath}`, status: result.preview?.status };
  }

  /** Promote the previewed page to the live host. The indexer picks it up on its own. */
  async publish(pagePath) {
    const result = await this.#post('live', pagePath);
    return { url: `${this.#settings.liveHost}${pagePath}`, status: result.live?.status };
  }

  /** What Edge Delivery knows about a path: whether it has a source, a preview, a live copy. */
  async status(pagePath) {
    const response = await fetch(this.#url('status', pagePath), {
      headers: { authorization: `token ${this.#settings.apiKey}` },
    });
    if (!response.ok) throw new Error(`edge delivery: status ${pagePath} failed (${response.status})`);
    const json = await response.json();
    return {
      source: json.preview?.sourceLocation ? 'found' : 'missing',
      preview: json.preview?.status,
      live: json.live?.status,
    };
  }
}
