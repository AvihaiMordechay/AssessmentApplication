import { HttpException, HttpStatus, type ArgumentsHost } from "@nestjs/common";
import type { ApiErrorBody } from "@assessment/shared";
import { describe, expect, it, vi, type Mock } from "vitest";
import { ApiExceptionFilter } from "./api-exception.filter";

describe("ApiExceptionFilter", () => {
  const filter = new ApiExceptionFilter();

  it("maps an HttpException envelope without changing it", () => {
    const envelope: ApiErrorBody = {
      code: "DATABASE_UNAVAILABLE",
      message: "Database is unavailable.",
      details: {},
    };
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));

    filter.catch(
      new HttpException(envelope, HttpStatus.SERVICE_UNAVAILABLE),
      hostWith(status),
    );

    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith(envelope);
  });

  it("hides unexpected errors and does not return a stack or a connection string", () => {
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const failure = new Error(
      "connect ECONNREFUSED postgres://assessment:s3cret@localhost:5432/assessment",
    );

    filter.catch(failure, hostWith(status));

    expect(status).toHaveBeenCalledWith(500);
    const body = json.mock.calls[0]?.[0] as ApiErrorBody;
    expect(body).toEqual({
      code: "INTERNAL_ERROR",
      message: "Internal server error.",
      details: {},
    });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("s3cret");
    expect(serialized).not.toContain("postgres://");
    expect(serialized).not.toContain("ECONNREFUSED");
    expect(serialized).not.toContain("Error:");
  });
});

function hostWith(status: Mock): ArgumentsHost {
  return {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({}),
    }),
  } as ArgumentsHost;
}
