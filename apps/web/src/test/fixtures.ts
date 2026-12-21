import type { PluginView } from '@platform/plugin-sdk';

export function pluginView(overrides: Partial<PluginView> = {}): PluginView {
  return {
    id: 'notes',
    name: 'Notes',
    version: '1.0.0',
    description: null,
    state: 'active',
    enabled: true,
    uiEntry: '/plugins/notes/index.js',
    health: { failureCount: 0, lastErrorAt: null, reason: null },
    ...overrides,
  };
}

export const errorBody = (code: string, message: string): { error: Record<string, unknown> } => ({
  error: { code, message, pluginId: null, details: null, requestId: 'req-1' },
});

export const sessionBody = (token = 'access-1'): Record<string, unknown> => ({
  accessToken: token,
  refreshToken: `refresh-for-${token}`,
  expiresIn: 86400,
  user: { id: 'u1', username: 'Admin', role: 'admin' },
});
