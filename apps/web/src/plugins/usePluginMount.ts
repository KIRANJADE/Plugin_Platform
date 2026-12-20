import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { PluginView } from '@platform/plugin-sdk';
import { useApi } from '../shared/api/ApiContext';
import { messageOf } from '../shared/messages';
import { useUiStore } from '../shared/state/uiStore';
import { createHostApi } from './hostApi';
import { loadPluginModule } from './loader';
import type { ModuleLoader } from './loader';

export type MountStatus =
  { status: 'loading' } | { status: 'ready' } | { status: 'none' } | { status: 'failed'; message: string };

export type MountKind = 'page' | 'widget';

/**
 * Mounts one plugin UI inside a Shadow DOM and unmounts it cleanly.
 * Handles: bundle fails to load, mount throws, runtime crash reported by the plugin, disabled mid-session.
 */
export function usePluginMount(
  plugin: Pick<PluginView, 'id' | 'uiEntry'>,
  load: ModuleLoader = loadPluginModule,
  kind: MountKind = 'page',
): { hostRef: React.RefObject<HTMLDivElement | null>; mount: MountStatus; retry: () => void } {
  const client = useApi();
  const pushToast = useUiStore((s) => s.pushToast);
  const navigate = useNavigate();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [mount, setMount] = useState<MountStatus>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const { id, uiEntry } = plugin;

  const hostApi = useMemo(
    () =>
      createHostApi({
        pluginId: id,
        client,
        notify: pushToast,
        reportError: (error) => setMount({ status: 'failed', message: messageOf(error) }),
        openPlugin: () => void navigate(`/plugin/${id}`),
      }),
    [id, client, pushToast, navigate, attempt],
  );

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return undefined;
    const shadow = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    const container = document.createElement('div');
    shadow.appendChild(container);
    let cancelled = false;
    let unmountPlugin: (() => void) | null = null;
    setMount({ status: 'loading' });

    load(uiEntry)
      .then((module) => {
        if (cancelled) return;
        if (kind === 'widget') {
          const { mountWidget, unmountWidget } = module;
          if (!mountWidget) {
            setMount({ status: 'none' });
            return;
          }
          mountWidget.call(module, container, hostApi);
          unmountPlugin = (): void => unmountWidget?.call(module, container);
        } else {
          module.mount(container, hostApi);
          unmountPlugin = (): void => module.unmount(container);
        }
        setMount({ status: 'ready' });
      })
      .catch((error: unknown) => {
        if (!cancelled) setMount({ status: 'failed', message: messageOf(error) });
      });

    return () => {
      cancelled = true;
      // Unmount outside React's commit phase: the plugin owns a separate React root.
      queueMicrotask(() => {
        try {
          unmountPlugin?.();
        } catch {
          // A plugin that fails to unmount must not affect the shell.
        }
        container.remove();
      });
    };
  }, [uiEntry, load, hostApi, kind]);

  return { hostRef, mount, retry };
}
