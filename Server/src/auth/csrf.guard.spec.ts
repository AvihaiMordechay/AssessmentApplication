import type { ExecutionContext } from "@nestjs/common";
import { HttpException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { CsrfGuard } from "./csrf.guard";

describe("CsrfGuard", () => {
  const guard = new CsrfGuard();

  it("allows GET without the header", () => {
    expect(guard.canActivate(context("GET"))).toBe(true);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])(
    "rejects %s without the header",
    (method) => {
      expect(() => guard.canActivate(context(method))).toThrow(HttpException);
      try {
        guard.canActivate(context(method));
      } catch (error) {
        expect((error as HttpException).getStatus()).toBe(403);
        expect((error as HttpException).getResponse()).toMatchObject({
          code: "CSRF_HEADER_MISSING",
        });
      }
    },
  );

  it("accepts the header value 1 on POST", () => {
    expect(guard.canActivate(context("POST", "1"))).toBe(true);
  });

  it("rejects a different header value", () => {
    expect(() => guard.canActivate(context("POST", "0"))).toThrow(
      HttpException,
    );
  });
});

function context(method: string, header?: string): ExecutionContext {
  const headers: Record<string, string> = {};
  if (header !== undefined) headers["x-assessment-request"] = header;
  return {
    switchToHttp: () => ({
      getRequest: () => ({ method, headers }),
    }),
  } as ExecutionContext;
}
