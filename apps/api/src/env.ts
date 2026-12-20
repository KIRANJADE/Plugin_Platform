import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Loads `.env` from the current folder, else from the repo root. Real environment variables always win. */
export function loadEnvFile(): void {
  const candidates = ['.env', fileURLToPath(new URL('../../../.env', import.meta.url))];
  const found = candidates.find((file) => existsSync(file));
  if (found) process.loadEnvFile(found);
}
