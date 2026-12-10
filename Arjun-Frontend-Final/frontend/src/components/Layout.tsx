import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { usingRealBackend } from "../api/client";

export default function Layout() {
  const { user, logout } = useAuth(); const nav = useNavigate();
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">Shift Handoff</div>
        <nav>
          <NavLink to="/" end>Dashboard</NavLink>
          <NavLink to="/tasks/new">New Task</NavLink>
          <NavLink to="/handoff">Handoff</NavLink>
          <NavLink to="/history">History</NavLink>
        </nav>
        <div className="user">
          <span className={`mode ${usingRealBackend ? "live" : ""}`} title={usingRealBackend ? "Connected to the FastAPI backend" : "Running on local demo data in this browser"}>
            {usingRealBackend ? "Live API" : "Demo data"}
          </span>
          <span>{user?.name} <small>({user?.role})</small></span>
          <button className="ghost" onClick={() => { logout(); nav("/login"); }}>Log out</button>
        </div>
      </header>
      <main><Outlet /></main>
    </div>
  );
}

export const Badge = ({ v }: { v: string }) => <span className={`badge b-${v.replace(/\s/g, "").toLowerCase()}`}>{v}</span>;
export const fmt = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "short", timeStyle: "short" });
export function age(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
}
export const ErrorBox = ({ msg }: { msg: string }) => (msg ? <div className="error" role="alert">{msg}</div> : null);
