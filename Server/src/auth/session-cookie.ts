import type { CookieOptions, Request, Response } from "express";
import { SESSION_COOKIE_NAME, SESSION_TTL_MS } from "./session.constants";

export function sessionCookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    maxAge: SESSION_TTL_MS,
  };
}

export function setSessionCookie(
  response: Response,
  sessionId: string,
  secure: boolean,
): void {
  response.cookie(SESSION_COOKIE_NAME, sessionId, sessionCookieOptions(secure));
}

export function clearSessionCookie(response: Response, secure: boolean): void {
  response.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
  });
}

export function readSessionCookie(request: Request): string | undefined {
  const cookies: unknown = request.cookies;
  if (typeof cookies !== "object" || cookies === null) return undefined;
  const value = (cookies as Record<string, unknown>)[SESSION_COOKIE_NAME];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
