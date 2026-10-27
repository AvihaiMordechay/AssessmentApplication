import {
  HttpException,
  HttpStatus,
  type ValidationError,
} from "@nestjs/common";
import type { ApiErrorBody } from "@assessment/shared";

export function validationExceptionFactory(
  errors: ValidationError[],
): HttpException {
  return new HttpException(
    {
      code: "VALIDATION_ERROR",
      message: "Validation failed.",
      details: { fields: flattenValidationErrors(errors) },
    } satisfies ApiErrorBody,
    HttpStatus.UNPROCESSABLE_ENTITY,
  );
}

export function flattenValidationErrors(
  errors: ValidationError[],
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};

  const visit = (error: ValidationError, prefix: string): void => {
    const path = prefix ? `${prefix}.${error.property}` : error.property;
    const constraints = error.constraints
      ? Object.values(error.constraints)
      : [];
    if (constraints.length > 0) {
      fields[path] = constraints;
    }
    for (const child of error.children ?? []) {
      visit(child, path);
    }
  };

  for (const error of errors) {
    visit(error, "");
  }

  return fields;
}
