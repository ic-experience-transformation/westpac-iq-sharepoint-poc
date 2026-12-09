/**
 * Where a built document goes. Both storages expose the same
 * `store(filePath, bytes) -> { location, editUrl, previewable }` so the
 * operations never ask which one they have. `previewable` says whether Edge
 * Delivery can see the document (it reads SharePoint, not this machine's disk);
 * it is also a property of the storage itself, for checks that run before storing.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GraphClient } from './graph.mjs';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** SharePoint through Microsoft Graph; `settings` is config.graph. */
export function graphStorage(settings) {
  const graph = new GraphClient(settings);
  return {
    previewable: true,
    async store(filePath, bytes) {
      const item = await graph.uploadFile(`${settings.root}/${filePath}`, bytes, DOCX);
      return { location: 'sharepoint', editUrl: item.webUrl, previewable: true };
    },
  };
}

/** A folder on this machine, for exercising the service without a tenant. */
export function localStorage(dir) {
  return {
    previewable: false,
    async store(filePath, bytes) {
      const target = path.join(dir, filePath);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, bytes);
      return { location: 'local', editUrl: `file://${target}`, previewable: false };
    },
  };
}
