import { HttpException, HttpStatus } from "@nestjs/common";
import type { ApiErrorBody } from "@assessment/shared";
import type { AuthFailure } from "./cognito-failures";

const authFailureHttp: Record<
  AuthFailure,
  { status: HttpStatus; code: string; message: string }
> = {
  invalid_credentials: {
    status: HttpStatus.UNAUTHORIZED,
    code: "INVALID_CREDENTIALS",
    message: "Email or password is incorrect.",
  },
  throttled: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    code: "AUTH_RATE_LIMITED",
    message: "Too many attempts. Try again later.",
  },
  invalid_reset_code: {
    status: HttpStatus.BAD_REQUEST,
    code: "INVALID_RESET_CODE",
    message: "The reset code is invalid.",
  },
  password_policy: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    code: "PASSWORD_POLICY",
    message: "The new password was not accepted.",
  },
  mfa_not_supported: {
    status: HttpStatus.NOT_IMPLEMENTED,
    code: "MFA_NOT_SUPPORTED",
    message: "This account cannot sign in from this form.",
  },
  password_change_required: {
    status: HttpStatus.NOT_IMPLEMENTED,
    code: "PASSWORD_CHANGE_REQUIRED",
    message: "This account must set a permanent password before signing in.",
  },
  unavailable: {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: "INTERNAL_ERROR",
    message: "Internal server error.",
  },
};

export class AuthProviderError extends Error {
  readonly failure: AuthFailure;

  constructor(failure: AuthFailure) {
    super("Authentication provider rejected the request.");
    this.name = "AuthProviderError";
    this.failure = failure;
  }
}

export function apiException(
  status: HttpStatus,
  code: string,
  message: string,
): HttpException {
  const body = { code, message, details: {} } satisfies ApiErrorBody;
  return new HttpException(body, status);
}

export function throwAuthFailure(failure: AuthFailure): never {
  const mapped = authFailureHttp[failure];
  throw apiException(mapped.status, mapped.code, mapped.message);
}
