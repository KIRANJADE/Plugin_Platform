import type { PluginView } from '@platform/plugin-sdk';
import { PluginStatusBadge } from '../../plugins/PluginStatusBadge';
import { Button } from '../../shared/ui/Button';
import styles from './PluginToggleRow.module.scss';

interface Props {
  plugin: PluginView;
  pending: boolean;
  onToggle: (id: string, enable: boolean) => void;
}

export function PluginToggleRow({ plugin, pending, onToggle }: Props): React.JSX.Element {
  const active = plugin.state === 'active';
  const incompatible = plugin.state === 'incompatible';
  return (
    <li className={styles.row}>
      <div className={styles.info}>
        <strong>{plugin.name}</strong> <span className={styles.version}>v{plugin.version}</span>{' '}
        <PluginStatusBadge state={plugin.state} />
        {plugin.description && <p>{plugin.description}</p>}
        {plugin.health.reason && <p className={styles.reason}>{plugin.health.reason}</p>}
      </div>
      <Button
        variant={active ? 'secondary' : 'primary'}
        disabled={pending || incompatible}
        aria-label={`${active ? 'Disable' : 'Enable'} ${plugin.name}`}
        onClick={() => onToggle(plugin.id, !active)}
      >
        {pending ? 'Working…' : active ? 'Disable' : 'Enable'}
      </Button>
    </li>
  );
}
