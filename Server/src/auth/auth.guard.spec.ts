import type { ExecutionContext } from "@nestjs/common";
import { HttpException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import type { Env } from "../config/env";
import { AuthGuard } from "./auth.guard";
import type { SessionService } from "./session.service";

const env = { COOKIE_SECURE: false } as Env;

describe("AuthGuard", () => {
  it("skips public handlers", async () => {
    const sessions = { resolve: vi.fn() };
    const guard = new AuthGuard(reflector(true), sessions as never, env);
    const http = context({});

    await expect(guard.canActivate(http.execution)).resolves.toBe(true);
    expect(sessions.resolve).not.toHaveBeenCalled();
    expect(http.response.clearCookie).not.toHaveBeenCalled();
  });

  it("returns UNAUTHENTICATED when the cookie is missing", async () => {
    const sessions = {
      resolve: vi.fn().mockResolvedValue({ status: "anonymous" }),
    };
    const guard = new AuthGuard(reflector(false), sessions as never, env);
    const http = context({});

    await expectFailure(guard.canActivate(http.execution), "UNAUTHENTICATED");
    expect(http.response.clearCookie).not.toHaveBeenCalled();
  });

  it("clears the cookie when the session row is expired", async () => {
    const sessions = {
      resolve: vi.fn().mockResolvedValue({ status: "expired" }),
    };
    const guard = new AuthGuard(
      reflector(false),
      sessions as unknown as SessionService,
      env,
    );
    const http = context({});

    await expectFailure(guard.canActivate(http.execution), "SESSION_EXPIRED");
    expect(http.response.clearCookie).toHaveBeenCalledWith(
      "assessment_session",
      expect.objectContaining({ httpOnly: true, path: "/", secure: false }),
    );
  });

  it("attaches the user from a live session", async () => {
    const user = {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Ada",
      email: "therapist@example.com",
    };
    const sessions = {
      resolve: vi.fn().mockResolvedValue({ status: "ok", user }),
    };
    const request = {
      cookies: {
        assessment_session: "22222222-2222-4222-8222-222222222222",
      },
    } as unknown as Request;
    const guard = new AuthGuard(
      reflector(false),
      sessions as unknown as SessionService,
      env,
    );
    const http = context(request);

    await expect(guard.canActivate(http.execution)).resolves.toBe(true);
    expect(request.user).toEqual(user);
    expect(sessions.resolve).toHaveBeenCalledWith(
      "22222222-2222-4222-8222-222222222222",
    );
    expect(http.response.clearCookie).not.toHaveBeenCalled();
  });
});

function reflector(isPublic: boolean): Reflector {
  return {
    getAllAndOverride: vi.fn().mockReturnValue(isPublic),
  } as unknown as Reflector;
}

function context(request: object): {
  execution: ExecutionContext;
  response: Response & { clearCookie: ReturnType<typeof vi.fn> };
} {
  const response = {
    clearCookie: vi.fn(),
  } as Response & { clearCookie: ReturnType<typeof vi.fn> };
  return {
    response,
    execution: {
      getHandler: () => "handler",
      getClass: () => "class",
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext,
  };
}

async function expectFailure(
  pending: Promise<boolean>,
  code: string,
): Promise<void> {
  try {
    await pending;
    throw new Error("expected the guard to reject");
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(401);
    expect((error as HttpException).getResponse()).toMatchObject({ code });
  }
}
