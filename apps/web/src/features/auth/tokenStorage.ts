import { z } from 'zod';

/** One key holds the whole login: both tokens and the user. */
export const STORAGE_KEY = 'plugin-platform.session';

const storedSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  user: z.object({ id: z.string(), username: z.string(), role: z.literal('admin') }),
  remember: z.boolean(),
});

export type StoredSession = z.infer<typeof storedSchema>;

/** Storage can throw (blocked, full, private mode). The app then simply works from memory for this visit. */
function attempt<T>(action: () => T, fallback: T): T {
  try {
    return action();
  } catch {
    return fallback;
  }
}

/** Reads the saved login. Damaged or unexpected data is deleted and treated as signed out. */
export function readStoredSession(): StoredSession | null {
  for (const area of [localStorage, sessionStorage]) {
    const raw = attempt(() => area.getItem(STORAGE_KEY), null);
    if (raw === null) continue;
    const parsed = attempt(() => storedSchema.safeParse(JSON.parse(raw)), null);
    if (parsed?.success) return parsed.data;
    attempt(() => area.removeItem(STORAGE_KEY), undefined);
  }
  return null;
}

/** "Remember me" saves to localStorage (survives closing the browser); otherwise to sessionStorage (this tab only). */
export function writeStoredSession(session: StoredSession): void {
  const [target, other] = session.remember ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
  attempt(() => other.removeItem(STORAGE_KEY), undefined);
  attempt(() => target.setItem(STORAGE_KEY, JSON.stringify(session)), undefined);
}

export function clearStoredSession(): void {
  attempt(() => localStorage.removeItem(STORAGE_KEY), undefined);
  attempt(() => sessionStorage.removeItem(STORAGE_KEY), undefined);
}
