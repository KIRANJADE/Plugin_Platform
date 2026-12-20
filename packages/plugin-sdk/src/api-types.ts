import type { PluginState } from './constants.js';

/** Response shapes shared by the host API and the web shell. */
export interface PluginView {
  id: string;
  name: string;
  version: string;
  description: string | null;
  state: PluginState;
  enabled: boolean;
  uiEntry: string;
  health: { failureCount: number; lastErrorAt: string | null; reason: string | null };
}

export interface PluginHealthView {
  id: string;
  state: PluginState;
  failureCount: number;
  lastErrorAt: string | null;
  reason: string | null;
}

export interface HealthReport {
  status: 'ok' | 'degraded';
  plugins: PluginHealthView[];
}
