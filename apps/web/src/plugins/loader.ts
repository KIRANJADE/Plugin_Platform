import type { PluginUiModule } from '@platform/plugin-sdk';

export type ModuleLoader = (entry: string) => Promise<PluginUiModule>;

export class PluginLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PluginLoadError';
  }
}

export function isUiModule(value: unknown): value is PluginUiModule {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v['mount'] === 'function' && typeof v['unmount'] === 'function';
}

/** Loads a plugin ESM bundle with a dynamic import and checks it matches the UI contract. */
export const loadPluginModule: ModuleLoader = async (entry) => {
  if (!entry.startsWith('/plugins/')) throw new PluginLoadError('Invalid plugin entry');
  let module: unknown;
  try {
    module = await import(/* @vite-ignore */ new URL(entry, window.location.origin).href);
  } catch {
    throw new PluginLoadError('The plugin could not be loaded.');
  }
  if (!isUiModule(module)) throw new PluginLoadError('The plugin does not follow the UI contract.');
  return module;
};
