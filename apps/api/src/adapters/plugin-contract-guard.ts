import type { PluginContract } from '@platform/plugin-sdk';

export function isPluginContract(value: unknown): value is PluginContract {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v['onActivate'] === 'function' && typeof v['onDeactivate'] === 'function';
}
