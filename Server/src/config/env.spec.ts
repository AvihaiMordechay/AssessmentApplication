import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "./env";

describe("parseEnv", () => {
  const valid = {
    DATABASE_URL:
      "postgresql://assessment:assessment@localhost:5432/assessment",
    CLIENT_ORIGIN: "http://localhost:5173",
    PORT: "3000",
    NODE_ENV: "test",
  };

  it("fails when DATABASE_URL is absent", () => {
    expect(() =>
      parseEnv({
        CLIENT_ORIGIN: valid.CLIENT_ORIGIN,
        PORT: valid.PORT,
        NODE_ENV: valid.NODE_ENV,
      }),
    ).toThrow(EnvValidationError);

    try {
      parseEnv({
        CLIENT_ORIGIN: valid.CLIENT_ORIGIN,
      });
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect(messageOf(error)).toContain("DATABASE_URL");
      expect(messageOf(error)).not.toContain("postgresql://");
    }
  });

  it("does not include the connection string when another field is invalid", () => {
    const secret =
      "postgresql://assessment:super-secret@localhost:5432/assessment";
    expect(() =>
      parseEnv({
        DATABASE_URL: secret,
        CLIENT_ORIGIN: "not-a-url",
      }),
    ).toThrow(EnvValidationError);

    try {
      parseEnv({
        DATABASE_URL: secret,
        CLIENT_ORIGIN: "not-a-url",
      });
    } catch (error) {
      expect(messageOf(error)).toContain("CLIENT_ORIGIN");
      expect(messageOf(error)).not.toContain("super-secret");
      expect(messageOf(error)).not.toContain(secret);
    }
  });

  it("defaults PORT and NODE_ENV", () => {
    const env = parseEnv({
      DATABASE_URL: valid.DATABASE_URL,
      CLIENT_ORIGIN: valid.CLIENT_ORIGIN,
    });

    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe("development");
  });
});

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "";
}
