import type { PluginState } from '@platform/plugin-sdk';
import styles from './PluginStatusBadge.module.scss';

const LABELS: Record<PluginState, string> = {
  installed: 'Installed',
  active: 'Active',
  disabled: 'Disabled',
  failed: 'Failed',
  incompatible: 'Incompatible',
};

export function PluginStatusBadge({ state }: { state: PluginState }): React.JSX.Element {
  return <span className={`${styles.badge} ${styles[state]}`}>{LABELS[state]}</span>;
}
