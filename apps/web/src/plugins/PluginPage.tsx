import { useParams } from 'react-router';
import { usePlugins } from '../features/plugin-admin/hooks';
import { messageOf } from '../shared/messages';
import { EmptyState } from '../shared/ui/EmptyState';
import { ErrorMessage } from '../shared/ui/ErrorMessage';
import { Spinner } from '../shared/ui/Spinner';
import { PluginErrorBoundary } from './PluginErrorBoundary';
import { PluginHost } from './PluginHost';
import styles from './PluginPage.module.scss';
import type { ModuleLoader } from './loader';

/** Route /plugin/:pluginId. Renders the plugin only while it is active; nothing is rendered otherwise. */
export function PluginPage({ load }: { load?: ModuleLoader }): React.JSX.Element {
  const { pluginId } = useParams();
  const plugins = usePlugins();

  if (plugins.isPending) return <Spinner label="Loading" />;
  if (plugins.isError)
    return <ErrorMessage message={messageOf(plugins.error)} onRetry={() => void plugins.refetch()} />;

  const plugin = plugins.data.find((p) => p.id === pluginId);
  if (!plugin) return <EmptyState title="Plugin not found" />;
  if (plugin.state !== 'active') {
    return (
      <EmptyState
        title={`${plugin.name} is not active`}
        hint={plugin.health.reason ?? 'Enable it on the Plugins page.'}
      />
    );
  }
  return (
    <section>
      <h1>{plugin.name}</h1>
      <p className={styles['subtitle']}>{plugin.description ?? `Plugin v${plugin.version}`}</p>
      <div className={styles['card']}>
        <PluginErrorBoundary pluginName={plugin.name}>
          <PluginHost key={plugin.id} plugin={plugin} {...(load ? { load } : {})} />
        </PluginErrorBoundary>
      </div>
    </section>
  );
}
