import { useNavigate } from 'react-router';
import type { PluginView } from '@platform/plugin-sdk';
import { PluginStatusBadge } from '../../plugins/PluginStatusBadge';
import { EmptyState } from '../../shared/ui/EmptyState';
import styles from './Panel.module.scss';

export function HealthPanel({ plugins }: { plugins: PluginView[] }): React.JSX.Element {
  const navigate = useNavigate();
  /** Active plugins open their own page; the others open the Plugins page, where they can be fixed. */
  const open = (plugin: PluginView): void =>
    void navigate(plugin.state === 'active' ? `/plugin/${plugin.id}` : '/plugins');
  const active = plugins.filter((p) => p.state === 'active').length;
  return (
    <section className={styles['panel']} aria-labelledby="health-title">
      <h2 id="health-title">Plugin health</h2>
      <p className={styles['sub']}>
        {active} of {plugins.length} active · updated every 10 seconds
      </p>
      {plugins.length === 0 ? (
        <EmptyState title="No plugins installed" />
      ) : (
        <div className={styles['scroll']}>
          <table className={styles['table']}>
            <thead>
              <tr>
                <th scope="col">Plugin</th>
                <th scope="col">Version</th>
                <th scope="col">Status</th>
                <th scope="col">Failures</th>
              </tr>
            </thead>
            <tbody>
              {plugins.map((plugin) => (
                <tr
                  key={plugin.id}
                  className={styles['clickable']}
                  tabIndex={0}
                  onClick={() => open(plugin)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') open(plugin);
                  }}
                >
                  <th scope="row">
                    {plugin.name}
                    {plugin.health.reason && <span className={styles['reason']}>{plugin.health.reason}</span>}
                  </th>
                  <td>v{plugin.version}</td>
                  <td>
                    <PluginStatusBadge state={plugin.state} />
                  </td>
                  <td>{plugin.health.failureCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
