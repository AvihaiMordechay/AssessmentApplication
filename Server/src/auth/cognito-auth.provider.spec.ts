import { Logger } from "@nestjs/common";
import { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import { createSecretHash } from "cognito-srp-helper";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../config/env";
import { AuthProviderError } from "./auth.errors";
import { CognitoAuthProvider } from "./cognito-auth.provider";

const env: Env = {
  DATABASE_URL: "postgresql://assessment:assessment@localhost:5433/assessment",
  CLIENT_ORIGIN: "http://localhost:5173",
  PORT: 3000,
  NODE_ENV: "test",
  COGNITO_REGION: "eu-north-1",
  COGNITO_USER_POOL_ID: "eu-north-1_test",
  COGNITO_CLIENT_ID: "test-client-id",
  COGNITO_CLIENT_SECRET: "test-client-secret",
  SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 5).toString("base64"),
  COOKIE_SECURE: false,
};

describe("CognitoAuthProvider", () => {
  const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});

  beforeEach(() => {
    warn.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("starts USER_SRP_AUTH and does not send the password", async () => {
    const send = vi.fn().mockResolvedValue({ ChallengeName: "SMS_MFA" });
    const provider = providerWith(send);

    await expect(
      provider.login("therapist@example.com", "hunter2"),
    ).rejects.toMatchObject({ failure: "mfa_not_supported" });

    const input = sentInput(send, 0);
    expect(input.AuthFlow).toBe("USER_SRP_AUTH");
    expect(input.AuthParameters).toMatchObject({
      USERNAME: "therapist@example.com",
      SECRET_HASH: secretHash("therapist@example.com"),
    });
    expect(JSON.stringify(input)).not.toContain("USER_PASSWORD_AUTH");
    expect(JSON.stringify(input)).not.toContain("hunter2");
    expect(send).toHaveBeenCalledOnce();
    expect(logged()).not.toContain("hunter2");
    expect(logged()).not.toContain("therapist@example.com");
  });

  it("maps a new-password challenge without calling the verifier", async () => {
    const send = vi
      .fn()
      .mockResolvedValue({ ChallengeName: "NEW_PASSWORD_REQUIRED" });
    const provider = providerWith(send);

    await expect(
      provider.login("therapist@example.com", "temp"),
    ).rejects.toMatchObject({
      failure: "password_change_required",
    });
    expect(send).toHaveBeenCalledOnce();
    expect(logged()).not.toContain("temp");
  });

  it("maps invalid credentials and logs only the Cognito error name", async () => {
    const send = vi.fn().mockRejectedValue(
      Object.assign(
        new Error("User is disabled. hunter2 therapist@example.com"),
        {
          name: "NotAuthorizedException",
        },
      ),
    );
    const provider = providerWith(send);

    await expect(
      provider.login("therapist@example.com", "hunter2"),
    ).rejects.toBeInstanceOf(AuthProviderError);
    await expect(
      provider.login("therapist@example.com", "hunter2"),
    ).rejects.toMatchObject({ failure: "invalid_credentials" });
    expect(logged()).toContain("NotAuthorizedException");
    expect(logged()).not.toContain("hunter2");
    expect(logged()).not.toContain("therapist@example.com");
  });

  it("maps a disabled-user failure that is not NotAuthorizedException", async () => {
    const send = vi.fn().mockRejectedValue(
      Object.assign(new Error("User is disabled."), {
        name: "UserLambdaValidationException",
      }),
    );
    const provider = providerWith(send);

    await expect(
      provider.forgotPassword("therapist@example.com"),
    ).rejects.toMatchObject({
      failure: "invalid_credentials",
    });
    expect(logged()).not.toContain("therapist@example.com");
  });

  it("keeps a throttle response when the message also mentions a disabled user", async () => {
    const send = vi.fn().mockRejectedValue(
      Object.assign(new Error("User is disabled."), {
        name: "LimitExceededException",
      }),
    );
    const provider = providerWith(send);

    await expect(
      provider.forgotPassword("therapist@example.com"),
    ).rejects.toMatchObject({
      failure: "throttled",
    });
  });

  it("maps an unknown user on forgot-password to invalid credentials", async () => {
    const send = vi.fn().mockRejectedValue(
      Object.assign(new Error("User does not exist."), {
        name: "UserNotFoundException",
      }),
    );
    const provider = providerWith(send);

    await expect(
      provider.forgotPassword("missing@example.com"),
    ).rejects.toMatchObject({
      failure: "invalid_credentials",
    });
    expect(sentInput(send, 0)).toMatchObject({
      Username: "missing@example.com",
      SecretHash: secretHash("missing@example.com"),
      ClientId: env.COGNITO_CLIENT_ID,
    });
  });

  it("passes the new password through and maps policy and code errors", async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error("policy"), {
          name: "InvalidPasswordException",
        }),
      )
      .mockRejectedValueOnce(
        Object.assign(new Error("code"), { name: "CodeMismatchException" }),
      )
      .mockRejectedValueOnce(
        Object.assign(new Error("expired"), { name: "ExpiredCodeException" }),
      );
    const provider = providerWith(send);

    await expect(
      provider.confirmForgotPassword(
        "therapist@example.com",
        "123456",
        "short",
      ),
    ).rejects.toMatchObject({ failure: "password_policy" });
    await expect(
      provider.confirmForgotPassword(
        "therapist@example.com",
        "123456",
        "short",
      ),
    ).rejects.toMatchObject({ failure: "invalid_reset_code" });
    await expect(
      provider.confirmForgotPassword(
        "therapist@example.com",
        "999999",
        "short",
      ),
    ).rejects.toMatchObject({ failure: "invalid_reset_code" });

    expect(sentInput(send, 0)).toMatchObject({
      Password: "short",
      ConfirmationCode: "123456",
      SecretHash: secretHash("therapist@example.com"),
    });
    expect(logged()).not.toContain("short");
    expect(logged()).not.toContain("123456");
  });

  it("refreshes with the email as USERNAME and the stored refresh token", async () => {
    const send = vi.fn().mockResolvedValue({
      AuthenticationResult: { ExpiresIn: 3600, RefreshToken: "rotated-token" },
    });
    const provider = providerWith(send);

    await expect(
      provider.refresh("therapist@example.com", "stored-refresh-token"),
    ).resolves.toEqual({
      refreshToken: "rotated-token",
      expiresInSeconds: 3600,
    });

    expect(sentInput(send, 0)).toMatchObject({
      AuthFlow: "REFRESH_TOKEN_AUTH",
      ClientId: env.COGNITO_CLIENT_ID,
      AuthParameters: {
        USERNAME: "therapist@example.com",
        REFRESH_TOKEN: "stored-refresh-token",
        SECRET_HASH: secretHash("therapist@example.com"),
      },
    });
    expect(logged()).not.toContain("stored-refresh-token");
    expect(logged()).not.toContain("rotated-token");
  });

  it("leaves the refresh token unset when Cognito does not rotate it", async () => {
    const send = vi.fn().mockResolvedValue({
      AuthenticationResult: { ExpiresIn: 1800 },
    });
    const provider = providerWith(send);

    await expect(
      provider.refresh("therapist@example.com", "stored-refresh-token"),
    ).resolves.toEqual({ refreshToken: null, expiresInSeconds: 1800 });
  });
});

function providerWith(send: ReturnType<typeof vi.fn>): CognitoAuthProvider {
  const client = {
    send,
    destroy: vi.fn(),
  } as unknown as CognitoIdentityProviderClient;
  return new CognitoAuthProvider(env, client);
}

function secretHash(username: string): string {
  return createSecretHash(
    username,
    env.COGNITO_CLIENT_ID,
    env.COGNITO_CLIENT_SECRET,
  );
}

function sentInput(
  send: ReturnType<typeof vi.fn>,
  call: number,
): Record<string, unknown> {
  const command = send.mock.calls[call]?.[0] as {
    input?: Record<string, unknown>;
  };
  return command.input ?? {};
}

function logged(): string {
  return vi
    .mocked(Logger.prototype.warn)
    .mock.calls.flat()
    .map((part) => String(part))
    .join(" ");
}
