const DEFAULT_API = 'http://localhost:3000/api';

export function apiBaseUrl(env: { VITE_API_BASE_URL?: string | undefined }): string {
  const value = env.VITE_API_BASE_URL?.trim();
  return value ? value : DEFAULT_API;
}
