import { describe, expect, it, vi } from "vitest";
import type { Response } from "express";
import {
  clearSessionCookie,
  sessionCookieOptions,
  setSessionCookie,
} from "./session-cookie";
import { SESSION_COOKIE_NAME, SESSION_TTL_MS } from "./session.constants";

describe("session cookies", () => {
  it("sets an httpOnly cookie whose max age is 24 hours", () => {
    expect(sessionCookieOptions(false)).toEqual({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: false,
      maxAge: SESSION_TTL_MS,
    });
    expect(SESSION_TTL_MS / 1000).toBe(86400);

    const cookie = vi.fn();
    const response = { cookie } as unknown as Response;
    setSessionCookie(response, "11111111-1111-4111-8111-111111111111", true);
    expect(cookie).toHaveBeenCalledWith(
      SESSION_COOKIE_NAME,
      "11111111-1111-4111-8111-111111111111",
      expect.objectContaining({
        secure: true,
        httpOnly: true,
        maxAge: 86_400_000,
      }),
    );
  });

  it("clears the same cookie name and path", () => {
    const clearCookie = vi.fn();
    clearSessionCookie({ clearCookie } as unknown as Response, false);
    expect(clearCookie).toHaveBeenCalledWith(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: false,
    });
  });
});
