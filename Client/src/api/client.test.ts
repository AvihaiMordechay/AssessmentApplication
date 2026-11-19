import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError, getMe, login, logout } from "./client";

const user = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Ada",
  email: "therapist@example.com",
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("api client", () => {
  it("sends the CSRF header on logout and accepts an empty 204", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(logout()).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/api/v1/auth/logout",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: expect.objectContaining({
          "X-Assessment-Request": "1",
        }),
      }),
    );
  });

  it("does not send the CSRF header on GET", async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(
        new Response(JSON.stringify(user), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getMe()).resolves.toEqual(user);

    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).not.toHaveProperty("X-Assessment-Request");
  });

  it("reads the shared error schema and does not send a remember-me flag", async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            code: "INVALID_CREDENTIALS",
            message: "Email or password is incorrect.",
            details: {},
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const error: unknown = await login({
      email: "therapist@example.com",
      password: "secret",
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({
      status: 401,
      code: "INVALID_CREDENTIALS",
    });
    const init = fetchMock.mock.calls[0]?.[1];
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "therapist@example.com",
      password: "secret",
    });
  });
});
