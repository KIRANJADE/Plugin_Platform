export interface AuthUser {
  id: string;
  username: string;
  role: 'admin';
}

export interface SessionResponse {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: AuthUser;
}

export interface LoginInput {
  username: string;
  password: string;
  remember: boolean;
}
