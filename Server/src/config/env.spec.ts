import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "./env";

describe("parseEnv", () => {
  const sessionKey = Buffer.alloc(32, 7).toString("base64");
  const valid = {
    DATABASE_URL:
      "postgresql://assessment:assessment@localhost:5432/assessment",
    CLIENT_ORIGIN: "http://localhost:5173",
    PORT: "3000",
    NODE_ENV: "test",
    COGNITO_REGION: "eu-north-1",
    COGNITO_USER_POOL_ID: "eu-north-1_example",
    COGNITO_CLIENT_ID: "client-id",
    COGNITO_CLIENT_SECRET: "client-secret-value",
    SESSION_ENCRYPTION_KEY: sessionKey,
    COOKIE_SECURE: "false",
  };

  it("fails when DATABASE_URL is absent", () => {
    const { DATABASE_URL: _databaseUrl, ...withoutDatabase } = valid;
    expect(() => parseEnv(withoutDatabase)).toThrow(EnvValidationError);

    try {
      parseEnv(withoutDatabase);
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect(messageOf(error)).toContain("DATABASE_URL");
      expect(messageOf(error)).not.toContain("postgresql://");
      expect(messageOf(error)).not.toContain(valid.COGNITO_CLIENT_SECRET);
    }
  });

  it("does not include the connection string when another field is invalid", () => {
    const secret =
      "postgresql://assessment:super-secret@localhost:5432/assessment";
    expect(() =>
      parseEnv({
        ...valid,
        DATABASE_URL: secret,
        CLIENT_ORIGIN: "not-a-url",
      }),
    ).toThrow(EnvValidationError);

    try {
      parseEnv({
        ...valid,
        DATABASE_URL: secret,
        CLIENT_ORIGIN: "not-a-url",
      });
    } catch (error) {
      expect(messageOf(error)).toContain("CLIENT_ORIGIN");
      expect(messageOf(error)).not.toContain("super-secret");
      expect(messageOf(error)).not.toContain(secret);
      expect(messageOf(error)).not.toContain(valid.COGNITO_CLIENT_SECRET);
      expect(messageOf(error)).not.toContain(sessionKey);
    }
  });

  it("defaults PORT and NODE_ENV", () => {
    const { PORT: _port, NODE_ENV: _nodeEnv, ...withoutDefaults } = valid;
    const env = parseEnv(withoutDefaults);

    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe("development");
  });

  it("parses Cognito settings and COOKIE_SECURE", () => {
    const env = parseEnv(valid);

    expect(env.COGNITO_REGION).toBe("eu-north-1");
    expect(env.COGNITO_USER_POOL_ID).toBe(valid.COGNITO_USER_POOL_ID);
    expect(env.COGNITO_CLIENT_ID).toBe(valid.COGNITO_CLIENT_ID);
    expect(env.COGNITO_CLIENT_SECRET).toBe(valid.COGNITO_CLIENT_SECRET);
    expect(env.SESSION_ENCRYPTION_KEY).toBe(sessionKey);
    expect(env.COOKIE_SECURE).toBe(false);
    expect(parseEnv({ ...valid, COOKIE_SECURE: "true" }).COOKIE_SECURE).toBe(
      true,
    );
  });

  it("lists missing Cognito fields by name only", () => {
    const {
      COGNITO_CLIENT_SECRET: _clientSecret,
      SESSION_ENCRYPTION_KEY: _sessionKey,
      ...incomplete
    } = valid;

    try {
      parseEnv(incomplete);
      expect.fail("expected invalid environment");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect(messageOf(error)).toContain("COGNITO_CLIENT_SECRET");
      expect(messageOf(error)).toContain("SESSION_ENCRYPTION_KEY");
      expect(messageOf(error)).not.toContain("client-secret-value");
      expect(messageOf(error)).not.toContain(sessionKey);
    }
  });

  it("rejects a session key that does not decode to 32 bytes", () => {
    const leaked = "this-key-must-not-appear-in-the-error";

    try {
      parseEnv({
        ...valid,
        SESSION_ENCRYPTION_KEY: leaked,
      });
      expect.fail("expected invalid environment");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect(messageOf(error)).toContain("SESSION_ENCRYPTION_KEY");
      expect(messageOf(error)).not.toContain(leaked);
    }

    expect(() =>
      parseEnv({
        ...valid,
        SESSION_ENCRYPTION_KEY: Buffer.alloc(16, 3).toString("base64"),
      }),
    ).toThrow(EnvValidationError);
  });

  it("rejects COOKIE_SECURE when it is missing or not true or false", () => {
    const { COOKIE_SECURE: _cookieSecure, ...withoutCookie } = valid;

    try {
      parseEnv(withoutCookie);
      expect.fail("expected invalid environment");
    } catch (error) {
      expect(messageOf(error)).toContain("COOKIE_SECURE");
    }

    try {
      parseEnv({ ...valid, COOKIE_SECURE: "yes" });
      expect.fail("expected invalid environment");
    } catch (error) {
      expect(messageOf(error)).toContain("COOKIE_SECURE");
      expect(messageOf(error)).not.toContain("yes");
    }
  });
});

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "";
}
