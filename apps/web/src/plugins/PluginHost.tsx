import type { PluginView } from '@platform/plugin-sdk';
import { Spinner } from '../shared/ui/Spinner';
import { PluginFailureCard } from './PluginFailureCard';
import type { ModuleLoader } from './loader';
import { usePluginMount } from './usePluginMount';

interface Props {
  plugin: Pick<PluginView, 'id' | 'name' | 'uiEntry'>;
  load?: ModuleLoader;
}

/** Loads and mounts one plugin. The plugin lives in a Shadow DOM; the card shows if anything fails. */
export function PluginHost({ plugin, load }: Props): React.JSX.Element {
  const { hostRef, mount, retry } = usePluginMount(plugin, load);
  return (
    <div>
      {mount.status === 'loading' && <Spinner label={`Loading ${plugin.name}`} />}
      {mount.status === 'failed' && (
        <PluginFailureCard pluginName={plugin.name} message={mount.message} onRetry={retry} />
      )}
      <div ref={hostRef} hidden={mount.status !== 'ready'} data-testid={`plugin-host-${plugin.id}`} />
    </div>
  );
}
