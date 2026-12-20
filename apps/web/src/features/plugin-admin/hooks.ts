import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { HealthReport, PluginView } from '@platform/plugin-sdk';
import { useApi } from '../../shared/api/ApiContext';
import { messageOf } from '../../shared/messages';
import { useUiStore } from '../../shared/state/uiStore';
import { fetchHealth, fetchPlugins, setPluginEnabled } from './api';

const REFRESH_MS = 10_000;

export const pluginsKey = ['plugins'] as const;
export const healthKey = ['health'] as const;

export function usePlugins(): ReturnType<typeof useQuery<PluginView[]>> {
  const client = useApi();
  return useQuery({ queryKey: pluginsKey, queryFn: () => fetchPlugins(client), refetchInterval: REFRESH_MS });
}

export function useHealth(): ReturnType<typeof useQuery<HealthReport>> {
  const client = useApi();
  return useQuery({ queryKey: healthKey, queryFn: () => fetchHealth(client), refetchInterval: REFRESH_MS });
}

export function useTogglePlugin(): ReturnType<typeof useMutation<PluginView, Error, { id: string; enable: boolean }>> {
  const client = useApi();
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  return useMutation({
    mutationFn: ({ id, enable }: { id: string; enable: boolean }) => setPluginEnabled(client, id, enable),
    onSuccess: (plugin, { enable }) => {
      pushToast(`${plugin.name} ${enable ? 'enabled' : 'disabled'}`, 'info');
    },
    onError: (error) => pushToast(messageOf(error), 'error'),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: pluginsKey }),
        queryClient.invalidateQueries({ queryKey: healthKey }),
      ]),
  });
}
