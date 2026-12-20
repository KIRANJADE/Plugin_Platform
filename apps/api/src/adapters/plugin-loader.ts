import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isPluginContract } from './plugin-contract-guard.js';
import type { PluginContract } from '@platform/plugin-sdk';
import type { PluginLoaderPort } from '../core/ports.js';

/** Resolves a manifest `backend.entry` such as "plugins/notes/api" to <pluginsDir>/notes/api/dist/index.js. */
export class FilePluginLoader implements PluginLoaderPort {
  constructor(private readonly pluginsDir: string) {}

  async load(backendEntry: string): Promise<PluginContract> {
    const relative = backendEntry.replace(/^plugins\//, '');
    if (relative.includes('..')) throw new Error('Invalid backend entry');
    const file = join(this.pluginsDir, relative, 'dist', 'index.js');
    await access(file);
    const module: unknown = await import(pathToFileURL(file).href);
    const candidate = (module as { default?: unknown }).default;
    if (!isPluginContract(candidate)) throw new Error('Plugin does not implement the contract');
    return candidate;
  }
}
