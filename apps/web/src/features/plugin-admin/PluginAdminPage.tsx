import { messageOf } from '../../shared/messages';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorMessage } from '../../shared/ui/ErrorMessage';
import { Spinner } from '../../shared/ui/Spinner';
import { usePlugins, useTogglePlugin } from './hooks';
import { PluginToggleRow } from './PluginToggleRow';
import styles from './PluginAdminPage.module.scss';

export function PluginAdminPage(): React.JSX.Element {
  const plugins = usePlugins();
  const toggle = useTogglePlugin();

  return (
    <section>
      <h1>Plugins</h1>
      <p className={styles['subtitle']}>Turn plugins on or off. Changes are saved on the server.</p>
      {plugins.isPending && <Spinner label="Loading plugins" />}
      {plugins.isError && <ErrorMessage message={messageOf(plugins.error)} onRetry={() => void plugins.refetch()} />}
      {plugins.isSuccess && plugins.data.length === 0 && (
        <EmptyState title="No plugins installed" hint="Add a plugin folder with a manifest." />
      )}
      {plugins.isSuccess && plugins.data.length > 0 && (
        <ul className={styles.list} aria-label="Installed plugins">
          {plugins.data.map((plugin) => (
            <PluginToggleRow
              key={plugin.id}
              plugin={plugin}
              pending={toggle.isPending && toggle.variables?.id === plugin.id}
              onToggle={(id, enable) => toggle.mutate({ id, enable })}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
