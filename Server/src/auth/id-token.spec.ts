import { describe, expect, it } from "vitest";
import { IdTokenError, readIdToken } from "./id-token";

describe("readIdToken", () => {
  it("reads sub, email, and name from the payload", () => {
    const token = jwt({
      sub: "cognito-sub",
      email: "therapist@example.com",
      name: "Ada",
    });

    expect(readIdToken(token)).toEqual({
      sub: "cognito-sub",
      email: "therapist@example.com",
      name: "Ada",
    });
  });

  it("treats a missing name as absent", () => {
    const token = jwt({ sub: "cognito-sub", email: "therapist@example.com" });

    expect(readIdToken(token).name).toBeNull();
  });

  it("rejects a payload without an email and does not echo the token", () => {
    const token = jwt({ sub: "cognito-sub", name: "Ada" });

    expect(() => readIdToken(token)).toThrow(IdTokenError);
    try {
      readIdToken(token);
    } catch (error) {
      expect(error).toBeInstanceOf(IdTokenError);
      expect((error as Error).message).not.toContain(token);
    }
  });
});

function jwt(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `header.${body}.signature`;
}
