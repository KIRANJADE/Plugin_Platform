import type { CookieOptions, Request, Response } from 'express';

export const REFRESH_COOKIE = 'refresh_token';
/** The cookie is only sent to the auth routes, never to the plugin APIs. */
const COOKIE_PATH = '/api/auth';

export interface CookieSettings {
  secure: boolean;
  sameSite: 'lax' | 'strict' | 'none';
}

/** Reads one cookie from the Cookie header. No cookie-parser package needed. */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const baseOptions = (settings: CookieSettings): CookieOptions => ({
  httpOnly: true,
  secure: settings.secure,
  sameSite: settings.sameSite,
  path: COOKIE_PATH,
});

export function setRefreshCookie(
  res: Response,
  token: string,
  maxAgeSeconds: number | null,
  settings: CookieSettings,
): void {
  res.cookie(REFRESH_COOKIE, token, {
    ...baseOptions(settings),
    ...(maxAgeSeconds === null ? {} : { maxAge: maxAgeSeconds * 1000 }),
  });
}

export function clearRefreshCookie(res: Response, settings: CookieSettings): void {
  res.clearCookie(REFRESH_COOKIE, baseOptions(settings));
}
