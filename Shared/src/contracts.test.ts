import { describe, expect, it } from "vitest";
import { apiErrorSchema } from "./api-error";
import {
  confirmForgotPasswordRequestSchema,
  forgotPasswordAcceptedSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  loginResponseSchema,
  userSchema,
} from "./auth";
import { healthResponseSchema } from "./health";

describe("shared API contracts", () => {
  it("accepts the health payload", () => {
    expect(
      healthResponseSchema.parse({ status: "ok", database: "up" }),
    ).toEqual({ status: "ok", database: "up" });
  });

  it("accepts the error envelope", () => {
    expect(
      apiErrorSchema.parse({
        code: "DATABASE_UNAVAILABLE",
        message: "Database is unavailable.",
        details: {},
      }),
    ).toEqual({
      code: "DATABASE_UNAVAILABLE",
      message: "Database is unavailable.",
      details: {},
    });
  });

  it("rejects an envelope without a code", () => {
    expect(
      apiErrorSchema.safeParse({
        message: "Database is unavailable.",
        details: {},
      }).success,
    ).toBe(false);
  });

  it("accepts a user and a login response without tokens", () => {
    const user = {
      id: "550e8400-e29b-41d4-a716-446655440000",
      name: "Therapist",
      email: "therapist@example.com",
    };

    expect(userSchema.parse(user)).toEqual(user);
    expect(loginResponseSchema.parse({ user })).toEqual({ user });
  });

  it("accepts login email and password and drops rememberMe", () => {
    expect(
      loginRequestSchema.parse({
        email: "therapist@example.com",
        password: "a",
        rememberMe: true,
      }),
    ).toEqual({
      email: "therapist@example.com",
      password: "a",
    });
  });

  it("rejects an invalid login email, an empty password, and a password over 256 characters", () => {
    expect(
      loginRequestSchema.safeParse({
        email: "not-an-email",
        password: "secret",
      }).success,
    ).toBe(false);
    expect(
      loginRequestSchema.safeParse({
        email: "therapist@example.com",
        password: "",
      }).success,
    ).toBe(false);
    expect(
      loginRequestSchema.safeParse({
        email: "therapist@example.com",
        password: "a".repeat(257),
      }).success,
    ).toBe(false);
    expect(
      loginRequestSchema.safeParse({
        email: `${"a".repeat(242)}@example.com`,
        password: "a".repeat(256),
      }).success,
    ).toBe(true);
  });

  it("accepts a forgot-password email and the accepted status", () => {
    expect(
      forgotPasswordRequestSchema.parse({
        email: "therapist@example.com",
      }),
    ).toEqual({ email: "therapist@example.com" });
    expect(forgotPasswordAcceptedSchema.parse({ status: "accepted" })).toEqual({
      status: "accepted",
    });
    expect(
      forgotPasswordAcceptedSchema.safeParse({ status: "sent" }).success,
    ).toBe(false);
  });

  it("accepts any non-empty new password and rejects an empty one", () => {
    expect(
      confirmForgotPasswordRequestSchema.parse({
        email: "therapist@example.com",
        code: "1",
        newPassword: "a",
      }),
    ).toEqual({
      email: "therapist@example.com",
      code: "1",
      newPassword: "a",
    });
    expect(
      confirmForgotPasswordRequestSchema.safeParse({
        email: "therapist@example.com",
        code: "123456",
        newPassword: "",
      }).success,
    ).toBe(false);
  });
});
