import type { User } from "@assessment/shared";
import { Navigate, Outlet } from "react-router-dom";
import { useSessionUser } from "./useSessionUser";

export interface SessionContext {
  user: User;
}

export function RequireAuth() {
  const session = useSessionUser();

  if (session.status === "loading") {
    return (
      <p role="status" className="session-status">
        בודק חיבור
      </p>
    );
  }
  if (session.status === "anonymous") {
    return <Navigate to="/login" replace />;
  }
  if (session.status === "unavailable") {
    return (
      <p role="status" className="session-status">
        השירות אינו זמין.
      </p>
    );
  }

  return <Outlet context={{ user: session.user } satisfies SessionContext} />;
}
