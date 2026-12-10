// A new customer signs up: their organization (hotel, hospital, warehouse...) and their own supervisor account.
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth";
import { useToast } from "../components/Toast";
import { Icon, Logo } from "../components/ui";

export default function Signup() {
  const { user, startSession } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ organization_name: "", name: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Already signed in: go to the app. (Not while finishing sign-up, which goes to the Team page itself.)
  if (user && !busy) return <Navigate to="/" replace />;
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (form.password.length < 8) return setError("Use at least 8 characters for your password.");
    if (form.password !== form.confirm) return setError("The passwords don't match.");
    setBusy(true);
    setError("");
    try {
      const { confirm: _, ...data } = form;
      startSession(await api.signup(data));
      toast(`Welcome! ${form.organization_name} is ready. Add your team from the Team page.`);
      nav("/team", { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand"><Logo /><span>Shift Handoff</span></div>
        <h1>Create your team's account</h1>
        <p className="subtle">You'll be the first supervisor. Then you can add your staff and start your first shift.</p>
        <form onSubmit={submit}>
          <label className="field">
            <span>Business name</span>
            <input value={form.organization_name} onChange={set("organization_name")} placeholder="e.g. Grand Harbor Hotel"
              maxLength={100} required autoFocus />
          </label>
          <label className="field">
            <span>Your name</span>
            <input autoComplete="name" value={form.name} onChange={set("name")} maxLength={100} required />
          </label>
          <label className="field">
            <span>Work email</span>
            <input type="email" autoComplete="email" value={form.email} onChange={set("email")} placeholder="you@company.com" required />
            <small className="field-help">You'll use this to sign in.</small>
          </label>
          <div className="field-row">
            <label className="field">
              <span>Password</span>
              <input type="password" autoComplete="new-password" value={form.password} onChange={set("password")} required />
            </label>
            <label className="field">
              <span>Confirm</span>
              <input type="password" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} required />
            </label>
          </div>
          <small className="field-help field-help-block">At least 8 characters.</small>
          {error && <div className="form-error" role="alert"><Icon name="alert" size={16} /> {error}</div>}
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Creating your account…" : "Create account"}</button>
        </form>
        <div className="auth-switch"><span>Already have an account?</span> <Link to="/login">Sign in</Link></div>
      </div>
    </div>
  );
}
