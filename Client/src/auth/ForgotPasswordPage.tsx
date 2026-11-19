import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { confirmPasswordReset, requestPasswordReset } from "../api/client";
import { resetErrorMessage } from "./messages";

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [step, setStep] = useState<"request" | "confirm">("request");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onRequest(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await requestPasswordReset({ email });
      setStep("confirm");
    } catch (caught) {
      setError(resetErrorMessage(caught));
    } finally {
      setPending(false);
    }
  }

  async function onConfirm(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await confirmPasswordReset({ email, code, newPassword });
      navigate("/login", { replace: true, state: { passwordReset: true } });
    } catch (caught) {
      setError(resetErrorMessage(caught));
      setPending(false);
    }
  }

  return (
    <div className="auth-screen">
      <main className="auth-panel">
        <h1>שכחתי סיסמה</h1>
        {step === "request" ? (
          <form
            className="auth-form"
            noValidate
            onSubmit={(event) => void onRequest(event)}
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
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" disabled={pending}>
              {pending ? "שולח…" : "שליחת קוד"}
            </button>
          </form>
        ) : (
          <form
            className="auth-form"
            noValidate
            onSubmit={(event) => void onConfirm(event)}
          >
            <p role="status">אם החשבון קיים, נשלח קוד לכתובת האימייל.</p>
            <label>
              קוד
              <input
                name="code"
                type="text"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            <label>
              סיסמה חדשה
              <input
                name="newPassword"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </label>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" disabled={pending}>
              {pending ? "מעדכן…" : "עדכון סיסמה"}
            </button>
          </form>
        )}
        <p className="auth-links">
          <Link to="/login">חזרה להתחברות</Link>
        </p>
      </main>
    </div>
  );
}
