import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "./app/router";

const user = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Ada",
  email: "therapist@example.com",
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("auth screens", () => {
  it("shows the Hebrew login form without remember-me or a pagehide logout", async () => {
    const added: string[] = [];
    const original = window.addEventListener.bind(window);
    vi.spyOn(window, "addEventListener").mockImplementation(
      (type, listener, options) => {
        added.push(String(type));
        original(type, listener as EventListener, options);
      },
    );
    const beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: beacon,
    });
    installFetch((url) => {
      if (url.endsWith("/api/v1/me")) {
        return jsonResponse(
          401,
          errorBody("UNAUTHENTICATED", "Authentication is required."),
        );
      }
      throw new Error(url);
    });

    renderAt("/login");

    expect(
      await screen.findByRole("button", { name: "כניסה למערכת" }),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("טוב לראות אותך");
    expect(screen.getByText("התחברות למערכת האבחון")).toBeTruthy();
    expect(screen.getByLabelText("כתובת אימייל")).toBeTruthy();
    expect(screen.getByLabelText("סיסמה")).toBeTruthy();
    expect((screen.getByLabelText("סיסמה") as HTMLInputElement).type).toBe(
      "password",
    );
    expect(screen.getByRole("link", { name: "שכחתי סיסמה" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "כניסה למערכת" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("פנייה לתמיכה");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(document.body.textContent).not.toContain("זכור אותי");
    expect(added).not.toContain("pagehide");
    expect(added).not.toContain("beforeunload");
    expect(beacon).not.toHaveBeenCalled();
  });

  it("sends an anonymous visit to /patients back to login", async () => {
    installFetch((url) => {
      if (url.endsWith("/api/v1/me")) {
        return jsonResponse(
          401,
          errorBody("UNAUTHENTICATED", "Authentication is required."),
        );
      }
      throw new Error(url);
    });

    renderAt("/patients");

    expect(
      await screen.findByRole("button", { name: "כניסה למערכת" }),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("טוב לראות אותך");
    expect(screen.getByTestId("path").textContent).toBe("/login");
  });

  it("keeps the email, clears the password, and sends the CSRF header", async () => {
    const fetchMock = installFetch((url) => {
      if (url.endsWith("/api/v1/me")) {
        return jsonResponse(
          401,
          errorBody("UNAUTHENTICATED", "Authentication is required."),
        );
      }
      if (url.endsWith("/api/v1/auth/login")) {
        return jsonResponse(
          401,
          errorBody("INVALID_CREDENTIALS", "Email or password is incorrect."),
        );
      }
      throw new Error(url);
    });

    renderAt("/login");
    await screen.findByRole("button", { name: "כניסה למערכת" });
    fireEvent.change(screen.getByLabelText("כתובת אימייל"), {
      target: { value: "therapist@example.com" },
    });
    fireEvent.change(screen.getByLabelText("סיסמה"), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "כניסה למערכת" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "האימייל או הסיסמה שגויים.",
    );
    expect(
      (screen.getByLabelText("כתובת אימייל") as HTMLInputElement).value,
    ).toBe("therapist@example.com");
    expect((screen.getByLabelText("סיסמה") as HTMLInputElement).value).toBe("");

    const loginCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith("/api/v1/auth/login"),
    );
    expect(loginCall?.[1]).toEqual(
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: expect.objectContaining({ "X-Assessment-Request": "1" }),
      }),
    );
  });

  it("disables submit while login is in flight", async () => {
    installFetch((url) => {
      if (url.endsWith("/api/v1/me")) {
        return jsonResponse(
          401,
          errorBody("UNAUTHENTICATED", "Authentication is required."),
        );
      }
      return new Promise<Response>(() => undefined);
    });

    renderAt("/login");
    await screen.findByRole("button", { name: "כניסה למערכת" });
    fireEvent.change(screen.getByLabelText("כתובת אימייל"), {
      target: { value: "therapist@example.com" },
    });
    fireEvent.change(screen.getByLabelText("סיסמה"), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "כניסה למערכת" }));

    const button = await screen.findByRole("button", { name: "מתחבר…" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the empty patient list after a signed-in visit to login", async () => {
    installFetch((url) => {
      if (url.endsWith("/api/v1/me")) return jsonResponse(200, user);
      throw new Error(url);
    });

    renderAt("/login");

    expect(await screen.findByText("עדיין אין מאובחנים")).toBeTruthy();
    expect(screen.getByText("Ada")).toBeTruthy();
    expect(screen.getByRole("link", { name: "מאובחנים" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "יציאה" })).toBeTruthy();
    expect(screen.getByTestId("path").textContent).toBe("/patients");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("does not say whether an email exists on the forgot-password page", async () => {
    installFetch((url) => {
      if (url.endsWith("/api/v1/auth/forgot-password")) {
        return jsonResponse(202, { status: "accepted" });
      }
      throw new Error(url);
    });

    renderAt("/forgot-password");
    fireEvent.change(screen.getByLabelText("כתובת אימייל"), {
      target: { value: "missing@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שליחת קוד" }));

    expect(
      await screen.findByText("אם החשבון קיים, נשלח קוד לכתובת האימייל."),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("לא נמצא");
    expect(document.body.textContent).not.toContain("תווים");
  });

  it("says a rejected new password was not accepted, without character rules", async () => {
    const fetchMock = installFetch((url) => {
      if (url.endsWith("/api/v1/auth/forgot-password")) {
        return jsonResponse(202, { status: "accepted" });
      }
      if (url.endsWith("/api/v1/auth/forgot-password/confirm")) {
        return jsonResponse(
          422,
          errorBody("PASSWORD_POLICY", "The new password was not accepted."),
        );
      }
      throw new Error(url);
    });

    renderAt("/forgot-password");
    fireEvent.change(screen.getByLabelText("כתובת אימייל"), {
      target: { value: "therapist@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שליחת קוד" }));
    await screen.findByLabelText("סיסמה חדשה");
    fireEvent.change(screen.getByLabelText("קוד"), {
      target: { value: "123456" },
    });
    fireEvent.change(screen.getByLabelText("סיסמה חדשה"), {
      target: { value: "short" },
    });
    fireEvent.click(screen.getByRole("button", { name: "עדכון סיסמה" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "הסיסמה החדשה לא התקבלה.",
    );
    expect(document.body.textContent).not.toContain("12");
    expect(document.body.textContent).not.toContain("אות גדולה");
    const confirmCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith("/api/v1/auth/forgot-password/confirm"),
    );
    expect(JSON.parse(String(confirmCall?.[1]?.body))).toEqual({
      email: "therapist@example.com",
      code: "123456",
      newPassword: "short",
    });
  });

  it.each(["MFA_NOT_SUPPORTED", "PASSWORD_CHANGE_REQUIRED"])(
    "explains that %s cannot sign in from this form yet",
    async (code) => {
      installFetch((url) => {
        if (url.endsWith("/api/v1/me")) {
          return jsonResponse(
            401,
            errorBody("UNAUTHENTICATED", "Authentication is required."),
          );
        }
        if (url.endsWith("/api/v1/auth/login")) {
          return jsonResponse(501, errorBody(code, "Unsupported."));
        }
        throw new Error(url);
      });

      renderAt("/login");
      await screen.findByRole("button", { name: "כניסה למערכת" });
      fireEvent.change(screen.getByLabelText("כתובת אימייל"), {
        target: { value: "therapist@example.com" },
      });
      fireEvent.change(screen.getByLabelText("סיסמה"), {
        target: { value: "secret" },
      });
      fireEvent.click(screen.getByRole("button", { name: "כניסה למערכת" }));

      expect((await screen.findByRole("alert")).textContent).toBe(
        "לא ניתן להתחבר לחשבון זה מהטופס עדיין.",
      );
      expect((screen.getByLabelText("סיסמה") as HTMLInputElement).value).toBe(
        "secret",
      );
      expect(document.body.textContent).not.toContain("Unsupported");
    },
  );

  it("shows a Hebrew outage message when login cannot reach the service", async () => {
    installFetch((url) => {
      if (url.endsWith("/api/v1/me")) {
        return jsonResponse(
          401,
          errorBody("UNAUTHENTICATED", "Authentication is required."),
        );
      }
      throw new TypeError("Failed to fetch");
    });

    renderAt("/login");
    await screen.findByRole("button", { name: "כניסה למערכת" });
    fireEvent.change(screen.getByLabelText("כתובת אימייל"), {
      target: { value: "therapist@example.com" },
    });
    fireEvent.change(screen.getByLabelText("סיסמה"), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "כניסה למערכת" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "השירות אינו זמין.",
    );
    expect(document.body.textContent).not.toContain("Failed");
    expect(document.body.textContent).not.toContain("Error");
  });

  it("sends / and an expired session to the login form", async () => {
    installFetch((url) => {
      if (url.endsWith("/api/v1/me")) {
        return jsonResponse(
          401,
          errorBody("SESSION_EXPIRED", "Session has expired."),
        );
      }
      throw new Error(url);
    });

    renderAt("/");

    expect(
      await screen.findByRole("button", { name: "כניסה למערכת" }),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("טוב לראות אותך");
    expect(screen.getByTestId("path").textContent).toBe("/login");
  });

  it("stays on /patients when the session check cannot reach the service", async () => {
    installFetch(() => {
      throw new TypeError("Failed to fetch");
    });

    renderAt("/patients");

    expect(await screen.findByText("השירות אינו זמין.")).toBeTruthy();
    expect(screen.getByTestId("path").textContent).toBe("/patients");
    expect(document.body.textContent).not.toContain("טוב לראות אותך");
    expect(document.body.textContent).not.toContain("Failed");
  });

  it("returns to login with a confirmation after the password is updated", async () => {
    installFetch((url) => {
      if (url.endsWith("/api/v1/auth/forgot-password/confirm")) {
        return new Response(null, { status: 204 });
      }
      if (url.endsWith("/api/v1/auth/forgot-password")) {
        return jsonResponse(202, { status: "accepted" });
      }
      if (url.endsWith("/api/v1/me")) {
        return jsonResponse(
          401,
          errorBody("UNAUTHENTICATED", "Authentication is required."),
        );
      }
      throw new Error(url);
    });

    renderAt("/forgot-password");
    fireEvent.change(screen.getByLabelText("כתובת אימייל"), {
      target: { value: "therapist@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שליחת קוד" }));
    await screen.findByLabelText("סיסמה חדשה");
    fireEvent.change(screen.getByLabelText("קוד"), {
      target: { value: "123456" },
    });
    fireEvent.change(screen.getByLabelText("סיסמה חדשה"), {
      target: { value: "a-new-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "עדכון סיסמה" }));

    expect(
      await screen.findByRole("button", { name: "כניסה למערכת" }),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("טוב לראות אותך");
    expect(screen.getByText("הסיסמה עודכנה. אפשר להתחבר.")).toBeTruthy();
    expect(screen.getByTestId("path").textContent).toBe("/login");
  });

  it("logs out and returns to the login form", async () => {
    let signedIn = true;
    const fetchMock = installFetch((url) => {
      if (url.endsWith("/api/v1/auth/logout")) {
        signedIn = false;
        return new Response(null, { status: 204 });
      }
      if (url.endsWith("/api/v1/me")) {
        return signedIn
          ? jsonResponse(200, user)
          : jsonResponse(
              401,
              errorBody("UNAUTHENTICATED", "Authentication is required."),
            );
      }
      throw new Error(url);
    });

    renderAt("/patients");
    await screen.findByText("עדיין אין מאובחנים");
    fireEvent.click(screen.getByRole("button", { name: "יציאה" }));

    expect(
      await screen.findByRole("button", { name: "כניסה למערכת" }),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("טוב לראות אותך");
    expect(screen.getByTestId("path").textContent).toBe("/login");
    const logoutCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith("/api/v1/auth/logout"),
    );
    expect(logoutCall?.[1]).toEqual(
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        headers: expect.objectContaining({ "X-Assessment-Request": "1" }),
      }),
    );
  });

  it("stays on the patient page when logout fails", async () => {
    installFetch((url) => {
      if (url.endsWith("/api/v1/me")) return jsonResponse(200, user);
      if (url.endsWith("/api/v1/auth/logout")) {
        throw new TypeError("Failed to fetch");
      }
      throw new Error(url);
    });

    renderAt("/patients");
    await screen.findByText("עדיין אין מאובחנים");
    fireEvent.click(screen.getByRole("button", { name: "יציאה" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "השירות אינו זמין.",
    );
    expect(screen.getByTestId("path").textContent).toBe("/patients");
    expect(document.body.textContent).not.toContain("Failed");
  });
});

function renderAt(path: string): void {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
      <LocationProbe />
    </MemoryRouter>,
  );
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="path">{location.pathname}</div>;
}

function installFetch(
  impl: (url: string, init?: RequestInit) => Response | Promise<Response>,
): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    return Promise.resolve(impl(url, init));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function errorBody(
  code: string,
  message: string,
): {
  code: string;
  message: string;
  details: Record<string, never>;
} {
  return { code, message, details: {} };
}
