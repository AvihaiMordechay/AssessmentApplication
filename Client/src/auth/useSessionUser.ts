import { useEffect, useState } from "react";
import type { User } from "@assessment/shared";
import { ApiRequestError, getMe } from "../api/client";

export type SessionLookup =
  | { status: "loading" }
  | { status: "authenticated"; user: User }
  | { status: "anonymous" }
  | { status: "unavailable" };

export function useSessionUser(): SessionLookup {
  const [session, setSession] = useState<SessionLookup>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getMe(controller.signal)
      .then((user) => {
        if (active) setSession({ status: "authenticated", user });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (error instanceof ApiRequestError && error.status === 401) {
          setSession({ status: "anonymous" });
          return;
        }
        setSession({ status: "unavailable" });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  return session;
}
