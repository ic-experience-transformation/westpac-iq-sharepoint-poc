/**
 * Service configuration from service/.env (never committed) or the process
 * environment. Every value the service needs is read here, once, so the rest
 * of the code never touches process.env. Missing required values fail at
 * startup, not on the first request.
 *
 * SERVICE_ENV_FILE names another env file; set it to an empty string to read
 * no file at all (deployments that inject real environment variables).
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serviceDir = path.dirname(fileURLToPath(import.meta.url));

/** KEY=value lines; quotes optional; # starts a comment. Process env wins over the file. */
function readEnvFile(file) {
  if (!existsSync(file)) return {};
  const entries = readFileSync(file, 'utf8').split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const eq = line.indexOf('=');
      return [line.slice(0, eq).trim(), line.slice(eq + 1).trim().replace(/^["']|["']$/g, '')];
    });
  return Object.fromEntries(entries);
}

function envFilePath() {
  const override = process.env.SERVICE_ENV_FILE;
  if (override === undefined) return path.join(serviceDir, '.env');
  if (override === '') return null;
  return path.resolve(override);
}

const envFile = envFilePath();
const env = { ...(envFile ? readEnvFile(envFile) : {}), ...process.env };

const required = (key) => {
  if (!env[key]) throw new Error(`service: ${key} is not set (see service/.env.example)`);
  return env[key];
};

/** "a.com, b.com" -> ["a.com", "b.com"]; empty means no allow-list. */
const commaList = (value) => (value || '').split(',').map((item) => item.trim()).filter(Boolean);

const UPLOAD_TARGETS = ['graph', 'local'];
const uploadTarget = env.UPLOAD_TARGET || (env.GRAPH_CLIENT_ID ? 'graph' : 'local');
if (!UPLOAD_TARGETS.includes(uploadTarget)) {
  throw new Error(`service: UPLOAD_TARGET must be one of ${UPLOAD_TARGETS.join(', ')}, not "${uploadTarget}"`);
}

/**
 * The SharePoint connection is only needed when documents go to SharePoint,
 * so the keys are required then and ignored in local mode.
 */
function graphSettings() {
  if (uploadTarget !== 'graph') return null;
  return {
    tenantId: required('GRAPH_TENANT_ID'),
    clientId: required('GRAPH_CLIENT_ID'),
    clientSecret: required('GRAPH_CLIENT_SECRET'),
    host: required('SHAREPOINT_HOST'),
    sitePath: required('SHAREPOINT_SITE_PATH'),
    root: (env.SHAREPOINT_ROOT || 'website').replace(/^\/|\/$/g, ''),
  };
}

export const config = {
  port: Number(env.PORT || 8787),
  /** Callers send `Authorization: Bearer <SERVICE_TOKEN>`; empty disables the check (local use). */
  serviceToken: env.SERVICE_TOKEN || '',
  eds: {
    org: required('EDS_ORG'),
    site: required('EDS_SITE'),
    apiKey: required('EDS_API_KEY'),
    previewHost: `https://main--${env.EDS_SITE}--${env.EDS_ORG}.aem.page`,
    liveHost: `https://main--${env.EDS_SITE}--${env.EDS_ORG}.aem.live`,
  },
  /**
   * Where documents are written. `graph` is the real thing (SharePoint via
   * Microsoft Graph); `local` writes under service/out so the builder and the
   * HTTP layer can be exercised before the app registration exists.
   */
  uploadTarget,
  graph: graphSettings(),
  localOutDir: path.join(serviceDir, 'out'),
  /** Hosts a brief may fetch its hero image from; empty allows any https host. */
  imageHosts: commaList(env.IMAGE_HOSTS),
};
