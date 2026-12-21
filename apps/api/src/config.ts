import { z } from 'zod';
import { PLATFORM_API_VERSION } from '@platform/plugin-sdk';

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: z.string().min(1),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((v) =>
      v
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  PLATFORM_API_VERSION: z.coerce.number().int().default(PLATFORM_API_VERSION),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  PLUGINS_DIR: z.string().optional(),
  MONGODB_DB: z.string().min(1).default('plugin-platform'),
  /** API docs at /api/docs. Off in production unless set to "true". */
  ENABLE_SWAGGER: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  /** Long random strings, different from each other. Generate with: openssl rand -base64 48 */
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().min(3_600).max(7_776_000).default(604_800),
  /** First admin user, created on start when it does not exist yet. Change the password for a real deployment. */
  ADMIN_USERNAME: z.string().trim().min(1).max(50).default('Admin'),
  ADMIN_PASSWORD: z.string().min(8).max(128).default('Admin@1234'),
  /** Proxies in front of the API in production: 1 = Render only, 2 = Vercel in front of Render. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  /** Use "none" when the web app and the API are on different sites (Vercel and Render). */
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).optional(),
});

export type AppConfig = z.infer<typeof schema> & {
  /** Cookie flags for the refresh token, worked out from NODE_ENV and COOKIE_SAMESITE. */
  cookie: { secure: boolean; sameSite: 'lax' | 'strict' | 'none' };
};

/** Reads and validates env. On failure it names the bad keys only, never their values. */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const result = schema.safeParse(env);
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map((i) => i.path.join('.')))].join(', ');
    throw new Error(`Invalid configuration. Check these environment variables: ${keys}`);
  }
  const data = result.data;
  if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
    throw new Error('Invalid configuration. Check these environment variables: JWT_ACCESS_SECRET, JWT_REFRESH_SECRET');
  }
  const sameSite = data.COOKIE_SAMESITE ?? (data.NODE_ENV === 'production' ? 'none' : 'lax');
  return { ...data, cookie: { sameSite, secure: sameSite === 'none' || data.NODE_ENV === 'production' } };
}
