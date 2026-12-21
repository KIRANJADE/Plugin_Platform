import type { AuthService } from './auth.service.js';

export const AUTH = Symbol('AUTH_RUNTIME');

export interface AuthRuntime {
  service: AuthService;
}
