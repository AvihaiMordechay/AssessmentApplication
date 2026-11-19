import { describe, expect, it } from "vitest";
import {
  decryptRefreshToken,
  encryptRefreshToken,
  InvalidSessionCiphertextError,
} from "./session-encryption";

describe("encryptRefreshToken", () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  const refreshToken = "fake-refresh-token-eyJhbGciOiJIUzI1NiJ9.payload";

  it("stores ciphertext that does not contain the refresh token", () => {
    const refreshTokenEncrypted = encryptRefreshToken(refreshToken, key);
    const storedBytes = Buffer.from(refreshTokenEncrypted, "base64");

    expect(refreshTokenEncrypted).not.toContain(refreshToken);
    expect(storedBytes.includes(Buffer.from(refreshToken, "utf8"))).toBe(false);
    expect(decryptRefreshToken(refreshTokenEncrypted, key)).toBe(refreshToken);
  });

  it("rejects a stored value whose auth tag was changed", () => {
    const refreshTokenEncrypted = encryptRefreshToken(refreshToken, key);
    const storedBytes = Buffer.from(refreshTokenEncrypted, "base64");
    storedBytes[12] ^= 0xff;

    expect(() =>
      decryptRefreshToken(storedBytes.toString("base64"), key),
    ).toThrow(InvalidSessionCiphertextError);
  });
});
