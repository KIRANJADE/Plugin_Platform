import type { HealthReport, PluginView } from '@platform/plugin-sdk';

export interface DashboardSummary {
  installed: number;
  active: number;
  disabled: number;
  needsAttention: number;
}

export function summarize(plugins: PluginView[]): DashboardSummary {
  return {
    installed: plugins.length,
    active: plugins.filter((p) => p.state === 'active').length,
    disabled: plugins.filter((p) => p.state === 'disabled' || p.state === 'installed').length,
    needsAttention: plugins.filter((p) => p.state === 'failed' || p.state === 'incompatible').length,
  };
}

export type HealthLabel = 'OK' | 'Issues' | 'Offline' | '…';

export function healthLabel(report: HealthReport | undefined, failed: boolean): HealthLabel {
  if (failed) return 'Offline';
  if (!report) return '…';
  return report.status === 'ok' ? 'OK' : 'Issues';
}
