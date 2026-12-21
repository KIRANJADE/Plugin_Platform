import type { AuthService } from './auth.service.js';
import type { CookieSettings } from './cookie.js';

export const AUTH = Symbol('AUTH_RUNTIME');

export interface AuthRuntime {
  service: AuthService;
  cookie: CookieSettings;
}
