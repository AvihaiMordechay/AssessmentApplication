import { HttpException } from "@nestjs/common";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import type { Env } from "../config/env";
import type { AuthProvider } from "./auth-provider";
import { AuthController, MeController } from "./auth.controller";
import { AuthProviderError } from "./auth.errors";
import { AuthRateLimiter } from "./auth-rate-limiter";
import type { SessionService } from "./session.service";

const env: Env = {
  DATABASE_URL: "postgresql://assessment:assessment@localhost:5433/assessment",
  CLIENT_ORIGIN: "http://localhost:5173",
  PORT: 3000,
  NODE_ENV: "test",
  COGNITO_REGION: "eu-north-1",
  COGNITO_USER_POOL_ID: "eu-north-1_test",
  COGNITO_CLIENT_ID: "test-client-id",
  COGNITO_CLIENT_SECRET: "test-client-secret",
  SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 6).toString("base64"),
  COOKIE_SECURE: false,
};

describe("AuthController", () => {
  it("returns the user, sets the session cookie, and hides the refresh token", async () => {
    const harness = build();
    harness.authProvider.login.mockResolvedValue({
      sub: "sub-1",
      email: "therapist@example.com",
      name: "Ada",
      refreshToken: "refresh-token-plaintext",
      expiresInSeconds: 3600,
    });
    harness.sessions.start.mockResolvedValue({
      sessionId: "11111111-1111-4111-8111-111111111111",
      user: {
        id: "22222222-2222-4222-8222-222222222222",
        name: "Ada",
        email: "therapist@example.com",
      },
    });

    const result = await harness.controller.login(
      { email: "therapist@example.com", password: "hunter2" },
      harness.request,
      harness.response,
    );

    expect(result).toEqual({
      user: {
        id: "22222222-2222-4222-8222-222222222222",
        name: "Ada",
        email: "therapist@example.com",
      },
    });
    expect(JSON.stringify(result)).not.toContain("refresh-token-plaintext");
    expect(harness.response.cookie).toHaveBeenCalledWith(
      "assessment_session",
      "11111111-1111-4111-8111-111111111111",
      expect.objectContaining({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: false,
        maxAge: 86_400_000,
      }),
    );
  });

  it.each([
    ["invalid_credentials", 401, "INVALID_CREDENTIALS"],
    ["throttled", 429, "AUTH_RATE_LIMITED"],
    ["mfa_not_supported", 501, "MFA_NOT_SUPPORTED"],
    ["password_change_required", 501, "PASSWORD_CHANGE_REQUIRED"],
  ] as const)("maps login failure %s", async (failure, status, code) => {
    const harness = build();
    harness.authProvider.login.mockRejectedValue(
      new AuthProviderError(failure),
    );

    await expectHttp(
      harness.controller.login(
        { email: "therapist@example.com", password: "hunter2" },
        harness.request,
        harness.response,
      ),
      status,
      code,
    );
    expect(harness.response.cookie).not.toHaveBeenCalled();
  });

  it("accepts forgot-password for an unknown email and rejects throttling", async () => {
    const harness = build();
    harness.authProvider.forgotPassword.mockRejectedValueOnce(
      new AuthProviderError("invalid_credentials"),
    );

    await expect(
      harness.controller.forgotPassword(
        { email: "missing@example.com" },
        harness.request,
      ),
    ).resolves.toEqual({ status: "accepted" });

    harness.authProvider.forgotPassword.mockRejectedValueOnce(
      new AuthProviderError("throttled"),
    );
    await expectHttp(
      harness.controller.forgotPassword(
        { email: "therapist@example.com" },
        harness.request,
      ),
      429,
      "AUTH_RATE_LIMITED",
    );
  });

  it("passes the new password through and maps policy rejection", async () => {
    const harness = build();
    harness.authProvider.confirmForgotPassword.mockRejectedValue(
      new AuthProviderError("password_policy"),
    );

    await expectHttp(
      harness.controller.confirmForgotPassword(
        {
          email: "therapist@example.com",
          code: "123456",
          newPassword: "short",
        },
        harness.request,
      ),
      422,
      "PASSWORD_POLICY",
    );
    expect(harness.authProvider.confirmForgotPassword).toHaveBeenCalledWith(
      "therapist@example.com",
      "123456",
      "short",
    );
  });

  it("maps an unknown account on confirm to an invalid reset code", async () => {
    const harness = build();
    harness.authProvider.confirmForgotPassword.mockRejectedValue(
      new AuthProviderError("invalid_credentials"),
    );

    await expectHttp(
      harness.controller.confirmForgotPassword(
        {
          email: "missing@example.com",
          code: "123456",
          newPassword: "short",
        },
        harness.request,
      ),
      400,
      "INVALID_RESET_CODE",
    );
  });

  it("shares the attempt limit across login and both forgot-password routes", async () => {
    const harness = build();
    harness.authProvider.login.mockRejectedValue(
      new AuthProviderError("invalid_credentials"),
    );
    harness.authProvider.forgotPassword.mockResolvedValue(undefined);

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await expectHttp(
        harness.controller.login(
          { email: "therapist@example.com", password: "hunter2" },
          harness.request,
          harness.response,
        ),
        401,
        "INVALID_CREDENTIALS",
      );
    }
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await harness.controller.forgotPassword(
        { email: "therapist@example.com" },
        harness.request,
      );
    }

    await expectHttp(
      harness.controller.confirmForgotPassword(
        {
          email: "therapist@example.com",
          code: "123456",
          newPassword: "short",
        },
        harness.request,
      ),
      429,
      "AUTH_RATE_LIMITED",
    );
    expect(harness.authProvider.confirmForgotPassword).not.toHaveBeenCalled();
  });

  it("clears the cookie on logout even when no session exists", async () => {
    const harness = build();

    await harness.controller.logout(harness.request, harness.response);

    expect(harness.sessions.revoke).toHaveBeenCalledWith(undefined);
    expect(harness.response.clearCookie).toHaveBeenCalledWith(
      "assessment_session",
      expect.objectContaining({ path: "/", httpOnly: true }),
    );
  });
});

describe("MeController", () => {
  const controller = new MeController();

  it("returns the user attached by the guard", () => {
    const request = {
      user: {
        id: "22222222-2222-4222-8222-222222222222",
        name: "Ada",
        email: "therapist@example.com",
      },
    } as Request;

    expect(controller.me(request)).toEqual(request.user);
  });

  it("rejects a request that has no user", async () => {
    await expectHttp(
      Promise.resolve().then(() => controller.me({} as Request)),
      401,
      "UNAUTHENTICATED",
    );
  });
});

function build(): {
  controller: AuthController;
  authProvider: AuthProvider & {
    login: ReturnType<typeof vi.fn>;
    forgotPassword: ReturnType<typeof vi.fn>;
    confirmForgotPassword: ReturnType<typeof vi.fn>;
  };
  sessions: {
    start: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };
  request: Request;
  response: Response & {
    cookie: ReturnType<typeof vi.fn>;
    clearCookie: ReturnType<typeof vi.fn>;
  };
} {
  const authProvider = {
    login: vi.fn(),
    refresh: vi.fn(),
    forgotPassword: vi.fn(),
    confirmForgotPassword: vi.fn(),
  };
  const sessions = {
    start: vi.fn(),
    resolve: vi.fn(),
    revoke: vi.fn(),
  };
  const controller = new AuthController(
    env,
    authProvider,
    sessions as unknown as SessionService,
    new AuthRateLimiter(),
  );
  const cookie = vi.fn();
  const clearCookie = vi.fn();
  return {
    controller,
    authProvider,
    sessions,
    request: { ip: "203.0.113.5", headers: {}, cookies: {} } as Request,
    response: { cookie, clearCookie } as Response & {
      cookie: ReturnType<typeof vi.fn>;
      clearCookie: ReturnType<typeof vi.fn>;
    },
  };
}

async function expectHttp(
  pending: Promise<unknown>,
  status: number,
  code: string,
): Promise<void> {
  try {
    await pending;
    throw new Error(`expected HTTP ${status}`);
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(status);
    expect((error as HttpException).getResponse()).toMatchObject({ code });
  }
}
