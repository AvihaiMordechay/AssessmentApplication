import { describe, expect, it } from "vitest";
import { apiErrorSchema } from "./api-error";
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
});
