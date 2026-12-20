import type { PluginView } from '@platform/plugin-sdk';
import type { PluginRecord } from '../core/registry.js';

export function toPluginView(record: PluginRecord): PluginView {
  return {
    id: record.manifest.id,
    name: record.manifest.name,
    version: record.manifest.version,
    description: record.manifest.description ?? null,
    state: record.state,
    enabled: record.enabled,
    uiEntry: record.manifest.ui.entry,
    health: { failureCount: record.failureCount, lastErrorAt: record.lastErrorAt, reason: record.reason },
  };
}
