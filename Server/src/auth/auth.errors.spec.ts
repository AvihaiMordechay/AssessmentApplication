import { type ArgumentsHost } from "@nestjs/common";
import { describe, expect, it, vi, type Mock } from "vitest";
import { ApiExceptionFilter } from "../common/api-exception.filter";
import { throwAuthFailure } from "./auth.errors";
import type { AuthFailure } from "./cognito-failures";

describe("throwAuthFailure", () => {
  it.each([
    ["invalid_credentials", 401, "INVALID_CREDENTIALS"],
    ["throttled", 429, "AUTH_RATE_LIMITED"],
    ["invalid_reset_code", 400, "INVALID_RESET_CODE"],
    ["password_policy", 422, "PASSWORD_POLICY"],
    ["mfa_not_supported", 501, "MFA_NOT_SUPPORTED"],
    ["password_change_required", 501, "PASSWORD_CHANGE_REQUIRED"],
    ["unavailable", 500, "INTERNAL_ERROR"],
  ] satisfies ReadonlyArray<readonly [AuthFailure, number, string]>)(
    "keeps %s on the response",
    (failure, statusCode, code) => {
      const filter = new ApiExceptionFilter();
      const json = vi.fn();
      const status = vi.fn(() => ({ json }));

      try {
        throwAuthFailure(failure);
      } catch (error) {
        filter.catch(error, hostWith(status));
      }

      expect(status).toHaveBeenCalledWith(statusCode);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({ code, details: {} }),
      );
    },
  );
});

function hostWith(status: Mock): ArgumentsHost {
  return {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({}),
    }),
  } as ArgumentsHost;
}
