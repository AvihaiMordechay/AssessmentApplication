import { useState } from "react";
import {
  NavLink,
  Outlet,
  useNavigate,
  useOutletContext,
} from "react-router-dom";
import { logout } from "../api/client";
import type { SessionContext } from "../auth/RequireAuth";

export function AppShell() {
  const { user } = useOutletContext<SessionContext>();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onLogout(): Promise<void> {
    setPending(true);
    setError(null);
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch {
      setError("השירות אינו זמין.");
      setPending(false);
    }
  }

  return (
    <div className="shell">
      <aside className="shell-side">
        <p className="shell-user">{user.name}</p>
        <nav>
          <NavLink to="/patients">מאובחנים</NavLink>
        </nav>
        <button
          type="button"
          onClick={() => void onLogout()}
          disabled={pending}
        >
          {pending ? "יוצא…" : "יציאה"}
        </button>
      </aside>
      <div className="shell-content">
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <Outlet />
      </div>
    </div>
  );
}
