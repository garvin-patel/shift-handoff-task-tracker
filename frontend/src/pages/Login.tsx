import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { Avatar, Icon, Logo } from "../components/ui";

// One shared demo login (a supervisor, so every feature is visible). It's a seed user from
// database/02_seed.sql and is shown only when DEMO_ACCOUNTS is on. Never use this for real customers.
const DEMO_EMAIL = "daniel.brooks@example.com";
const DEMO_PASSWORD = "password123";

export default function Login() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={from} replace />;

  async function signIn(e: string, p: string) {
    setBusy(true);
    setError("");
    try {
      await login(e, p);
      nav(from, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    signIn(email, password);
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand"><Logo /><span>Shift Handoff</span></div>
        <h1>Sign in</h1>
        <p className="subtle">Unfinished work follows the shift, not the person who started it.</p>
        <form onSubmit={submit}>
          <label className="field">
            <span>Work email</span>
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="you@hotel.com" required autoFocus />
          </label>
          <label className="field">
            <span className="label-row">Password <Link to="/forgot-password" className="link-sm">Forgot password?</Link></span>
            <input type="password" autoComplete="current-password" value={password}
              onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <div className="form-error" role="alert"><Icon name="alert" size={16} /> {error}</div>}
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <div className="auth-switch">
          <span>New to Shift Handoff?</span> <Link to="/signup">Create an account for your team</Link>
        </div>
        <p className="login-help">Joining a team that already uses it? Ask your supervisor to add you.</p>
      </div>

      {(import.meta.env.DEV || import.meta.env.VITE_DEMO_ACCOUNTS === "true") && (
        <section className="demo-panel demo-login" aria-label="Demo login">
          <header>
            <strong>Try the demo</strong>
            <span className="subtle">Sign in as Daniel, the Evening supervisor at Grand Harbor Hotel, to see every feature.</span>
          </header>
          <dl className="demo-creds">
            <div><dt>Email</dt><dd><code>{DEMO_EMAIL}</code></dd></div>
            <div><dt>Password</dt><dd><code>{DEMO_PASSWORD}</code></dd></div>
          </dl>
          <div className="demo-actions">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => signIn(DEMO_EMAIL, DEMO_PASSWORD)}>
              <Avatar name="Daniel Brooks" size="sm" /> Sign in as Daniel
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setEmail(DEMO_EMAIL); setPassword(DEMO_PASSWORD); }}>
              Fill in the form
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
