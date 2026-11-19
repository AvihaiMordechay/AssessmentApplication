import { ApiRequestError } from "../api/client";

export function loginErrorMessage(error: unknown): {
  text: string;
  clearPassword: boolean;
} {
  if (error instanceof ApiRequestError) {
    if (error.code === "INVALID_CREDENTIALS") {
      return { text: "האימייל או הסיסמה שגויים.", clearPassword: true };
    }
    if (
      error.code === "MFA_NOT_SUPPORTED" ||
      error.code === "PASSWORD_CHANGE_REQUIRED"
    ) {
      return {
        text: "לא ניתן להתחבר לחשבון זה מהטופס עדיין.",
        clearPassword: false,
      };
    }
    if (error.code === "AUTH_RATE_LIMITED") {
      return {
        text: "יותר מדי ניסיונות. נסו שוב מאוחר יותר.",
        clearPassword: false,
      };
    }
    if (error.code === "VALIDATION_ERROR") {
      return { text: "הפרטים שהוזנו אינם תקינים.", clearPassword: false };
    }
  }
  return { text: "השירות אינו זמין.", clearPassword: false };
}

export function resetErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.code === "PASSWORD_POLICY") {
      return "הסיסמה החדשה לא התקבלה.";
    }
    if (error.code === "INVALID_RESET_CODE") {
      return "הקוד אינו תקין.";
    }
    if (error.code === "AUTH_RATE_LIMITED") {
      return "יותר מדי ניסיונות. נסו שוב מאוחר יותר.";
    }
    if (error.code === "VALIDATION_ERROR") {
      return "הפרטים שהוזנו אינם תקינים.";
    }
  }
  return "השירות אינו זמין.";
}
