import { HttpStatus } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { validationExceptionFactory } from "./validation-exception";

describe("validationExceptionFactory", () => {
  it("returns 422 and field details", () => {
    const exception = validationExceptionFactory([
      {
        property: "email",
        constraints: { isEmail: "email must be an email" },
        children: [],
      },
    ]);

    expect(exception.getStatus()).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(exception.getResponse()).toEqual({
      code: "VALIDATION_ERROR",
      message: "Validation failed.",
      details: { fields: { email: ["email must be an email"] } },
    });
  });
});
