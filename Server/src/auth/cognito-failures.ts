export type AuthFailure =
  | "invalid_credentials"
  | "throttled"
  | "invalid_reset_code"
  | "password_policy"
  | "mfa_not_supported"
  | "password_change_required"
  | "unavailable";

export function cognitoErrorName(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("name" in error)) {
    return undefined;
  }
  const name = (error as { name: unknown }).name;
  if (typeof name !== "string" || !name.endsWith("Exception")) return undefined;
  return name;
}

export function isDisabledUserError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("message" in error)) {
    return false;
  }
  const message = (error as { message: unknown }).message;
  return typeof message === "string" && /user is disabled/i.test(message);
}

export function failureForCognitoName(name: string): AuthFailure {
  switch (name) {
    case "NotAuthorizedException":
    case "UserNotFoundException":
      return "invalid_credentials";
    case "TooManyRequestsException":
    case "LimitExceededException":
      return "throttled";
    case "CodeMismatchException":
    case "ExpiredCodeException":
      return "invalid_reset_code";
    case "InvalidPasswordException":
      return "password_policy";
    case "PasswordResetRequiredException":
      return "password_change_required";
    default:
      return "unavailable";
  }
}

export function failureForChallenge(challengeName: string): AuthFailure {
  if (challengeName === "NEW_PASSWORD_REQUIRED") {
    return "password_change_required";
  }
  return "mfa_not_supported";
}

export function isSrpHelperError(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
  return (
    error.name === "SignSrpSessionError" ||
    error.name.startsWith("Missing") ||
    error.name.startsWith("AbortOnZero")
  );
}
