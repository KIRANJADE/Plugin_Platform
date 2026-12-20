import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export interface RawManifest {
  source: string;
  data: unknown;
}

/** Reads <pluginsDir>/<name>/manifest.json. A broken file is reported, never thrown, so one bad plugin cannot stop boot. */
export async function readManifests(pluginsDir: string): Promise<{ manifests: RawManifest[]; errors: string[] }> {
  const manifests: RawManifest[] = [];
  const errors: string[] = [];
  const entries = await readdir(pluginsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const file = join(pluginsDir, entry.name, 'manifest.json');
    try {
      manifests.push({ source: entry.name, data: JSON.parse(await readFile(file, 'utf8')) });
    } catch {
      errors.push(`${entry.name}: manifest.json missing or not valid JSON`);
    }
  }
  return { manifests, errors };
}
