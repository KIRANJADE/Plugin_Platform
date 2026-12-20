import { useEffect } from 'react';
import type { PluginView } from '@platform/plugin-sdk';
import { PluginFailureCard } from './PluginFailureCard';
import type { ModuleLoader } from './loader';
import { usePluginMount } from './usePluginMount';

interface Props {
  plugin: Pick<PluginView, 'id' | 'name' | 'uiEntry'>;
  load?: ModuleLoader;
  /** Called when the widget becomes visible or goes away, so the page can rearrange itself. */
  onVisible?: (pluginId: string, visible: boolean) => void;
}

/** Mounts a plugin's optional dashboard widget. Renders nothing when the plugin has no widget. */
export function PluginWidget({ plugin, load, onVisible }: Props): React.JSX.Element {
  const { hostRef, mount, retry } = usePluginMount(plugin, load, 'widget');
  const visible = mount.status === 'ready' || mount.status === 'failed';
  useEffect(() => {
    onVisible?.(plugin.id, visible);
    return () => onVisible?.(plugin.id, false);
  }, [plugin.id, visible, onVisible]);
  return (
    <div hidden={mount.status === 'none'}>
      {mount.status === 'failed' && (
        <PluginFailureCard pluginName={plugin.name} message={mount.message} onRetry={retry} />
      )}
      <div ref={hostRef} hidden={mount.status !== 'ready'} data-testid={`plugin-widget-${plugin.id}`} />
    </div>
  );
}
