import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { login } from "../api/client";
import { loginErrorMessage } from "./messages";
import { useSessionUser } from "./useSessionUser";

export function LoginPage() {
  const session = useSessionUser();
  const location = useLocation();

  if (session.status === "loading") {
    return (
      <p role="status" className="session-status">
        בודק חיבור
      </p>
    );
  }
  if (session.status === "authenticated") {
    return <Navigate to="/patients" replace />;
  }

  return <LoginForm passwordReset={isPasswordReset(location.state)} />;
}

function LoginForm({ passwordReset }: { passwordReset: boolean }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await login({ email, password });
      navigate("/patients", { replace: true });
    } catch (caught) {
      const message = loginErrorMessage(caught);
      if (message.clearPassword) setPassword("");
      setError(message.text);
      setPending(false);
    }
  }

  return (
    <div className="auth-screen">
      <main className="auth-panel">
        <p className="subtitle">התחברות למערכת האבחון</p>
        {passwordReset ? (
          <p role="status">הסיסמה עודכנה. אפשר להתחבר.</p>
        ) : null}
        <form
          className="auth-form"
          noValidate
          onSubmit={(event) => void onSubmit(event)}
        >
          <label>
            כתובת אימייל
            <input
              name="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            סיסמה
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <p className="auth-links">
            <Link to="/forgot-password">שכחתי סיסמה</Link>
          </p>
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={pending}>
            {pending ? "מתחבר…" : "כניסה למערכת"}
          </button>
        </form>
      </main>
    </div>
  );
}

function isPasswordReset(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    "passwordReset" in state &&
    (state as { passwordReset?: unknown }).passwordReset === true
  );
}
