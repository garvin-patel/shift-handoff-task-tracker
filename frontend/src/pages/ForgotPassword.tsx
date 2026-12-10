// Step 1 of resetting a forgotten password: ask for the email and send a link.
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { Icon, Logo } from "../components/ui";

const SHOW_TEST_INBOX = import.meta.env.DEV || import.meta.env.VITE_DEMO_ACCOUNTS === "true";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand"><Logo /><span>Shift Handoff</span></div>
        {sent ? (
          <>
            <div className="auth-icon"><Icon name="mail" size={22} /></div>
            <h1>Check your email</h1>
            <p className="subtle">If <strong>{email}</strong> has an account, we've sent a link to reset the password. It works once, for the next hour.</p>
            {SHOW_TEST_INBOX && (
              <p className="test-inbox">
                <Icon name="alert" size={14} />
                <span>Testing locally? Emails go to the Mailpit test inbox at{" "}
                  <a href="http://localhost:8025" target="_blank" rel="noreferrer">localhost:8025</a>.</span>
              </p>
            )}
            <button className="btn btn-ghost btn-block" onClick={() => setSent(false)}>Use a different email</button>
          </>
        ) : (
          <>
            <h1>Forgot your password?</h1>
            <p className="subtle">Enter your work email and we'll send you a link to choose a new one.</p>
            <form onSubmit={submit}>
              <label className="field">
                <span>Work email</span>
                <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
              </label>
              {error && <div className="form-error" role="alert"><Icon name="alert" size={16} /> {error}</div>}
              <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
            </form>
          </>
        )}
        <div className="auth-switch"><Link to="/login"><Icon name="back" size={14} /> Back to sign in</Link></div>
      </div>
    </div>
  );
}
