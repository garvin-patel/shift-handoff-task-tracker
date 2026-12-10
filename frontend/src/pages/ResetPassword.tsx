// Step 2: the link from the email opens this page to choose a new password.
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth";
import { useToast } from "../components/Toast";
import { Icon, Logo } from "../components/ui";

export default function ResetPassword() {
  const token = useSearchParams()[0].get("token") ?? "";
  const { startSession } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Use at least 8 characters for the new password.");
    if (password !== confirm) return setError("The passwords don't match.");
    setBusy(true);
    setError("");
    try {
      startSession(await api.resetPassword(token, password));
      toast("Password changed. You're signed in.");
      nav("/", { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand"><Logo /><span>Shift Handoff</span></div>
        {!token ? (
          <>
            <h1>This link is incomplete</h1>
            <p className="subtle">Open the link from the email again, or ask for a new one.</p>
            <Link to="/forgot-password" className="btn btn-primary btn-block">Send a new link</Link>
          </>
        ) : (
          <>
            <h1>Choose a new password</h1>
            <p className="subtle">After this, sign in with your new password. The old one stops working.</p>
            <form onSubmit={submit}>
              <label className="field">
                <span>New password</span>
                <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
                <small className="field-help">At least 8 characters.</small>
              </label>
              <label className="field">
                <span>Confirm new password</span>
                <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
              </label>
              {error && (
                <div className="form-error" role="alert">
                  <Icon name="alert" size={16} /> {error}
                  {error.includes("expired") && <> <Link to="/forgot-password">Get a new link</Link></>}
                </div>
              )}
              <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Saving…" : "Set new password"}</button>
            </form>
          </>
        )}
        <div className="auth-switch"><Link to="/login"><Icon name="back" size={14} /> Back to sign in</Link></div>
      </div>
    </div>
  );
}
