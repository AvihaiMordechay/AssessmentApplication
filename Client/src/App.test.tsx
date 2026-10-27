import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("App", () => {
  it("renders the Hebrew loading label", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined)),
    );

    render(<App />);

    expect(screen.getByRole("status").textContent).toBe("בודק חיבור");
  });

  it("shows the connected sentence when health succeeds", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ status: "ok", database: "up" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    expect(
      await screen.findByText("המערכת מחוברת ומסד הנתונים זמין."),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/api/v1/health",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("shows a Hebrew failure sentence when health fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              code: "DATABASE_UNAVAILABLE",
              message: "Database is unavailable.",
              details: {},
            }),
            { status: 503, headers: { "Content-Type": "application/json" } },
          ),
        ),
      ),
    );

    render(<App />);

    const status = await screen.findByRole("status");
    expect(status.textContent).toBe("השירות אינו זמין.");
    expect(document.body.textContent).not.toContain("Error");
    expect(document.body.textContent).not.toContain("stack");
  });
});
