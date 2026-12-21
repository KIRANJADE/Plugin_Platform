export interface AuthUser {
  id: string;
  username: string;
  role: 'admin';
}

export interface SessionResponse {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: AuthUser;
}

export interface LoginInput {
  username: string;
  password: string;
  /** Ticked: keep the login after the browser is closed (localStorage). Unticked: until the tab is closed. */
  remember: boolean;
}
