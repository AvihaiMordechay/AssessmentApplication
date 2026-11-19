export const AUTH_PROVIDER = Symbol("AUTH_PROVIDER");

export interface LoginIdentity {
  sub: string;
  email: string;
  name: string | null;
  refreshToken: string;
  expiresInSeconds: number;
}

export interface RefreshedTokens {
  refreshToken: string | null;
  expiresInSeconds: number;
}

export interface AuthProvider {
  login(email: string, password: string): Promise<LoginIdentity>;
  refresh(email: string, refreshToken: string): Promise<RefreshedTokens>;
  forgotPassword(email: string): Promise<void>;
  confirmForgotPassword(
    email: string,
    code: string,
    newPassword: string,
  ): Promise<void>;
}
