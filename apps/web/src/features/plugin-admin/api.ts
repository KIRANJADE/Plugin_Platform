import type { HealthReport, PluginView } from '@platform/plugin-sdk';
import type { HttpClient } from '../../shared/api/http';

export const fetchPlugins = (client: HttpClient): Promise<PluginView[]> => client.get<PluginView[]>('/plugins');
export const fetchHealth = (client: HttpClient): Promise<HealthReport> => client.get<HealthReport>('/health');
export const setPluginEnabled = (client: HttpClient, id: string, enable: boolean): Promise<PluginView> =>
  client.post<PluginView>(`/plugins/${encodeURIComponent(id)}/${enable ? 'enable' : 'disable'}`);
