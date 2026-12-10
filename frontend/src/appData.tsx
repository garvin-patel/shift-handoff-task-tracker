// Data most screens need: the current shift, the handoff it received, and the staff list.
// It also keeps every screen live: every 15 seconds (and when you come back to the tab)
// it re-checks the server and bumps `version`, which screens use to reload their own data.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api/client";
import type { Handoff, Shift, User } from "./types";

const LIVE_INTERVAL_MS = 15_000;

interface AppData {
  shift: Shift | null;
  incoming: Handoff | null;
  users: User[];
  departments: string[];
  loaded: boolean;
  refresh: () => Promise<void>;
  // Goes up by one on every live update. Add it to a useEffect's dependencies to reload with it.
  version: number;
  lastSync: Date | null;
}

const AppDataContext = createContext<AppData>(null!);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [shift, setShift] = useState<Shift | null>(null);
  const [incoming, setIncoming] = useState<Handoff | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, h, u] = await Promise.all([api.currentShift(), api.incomingHandoff(), api.users()]);
      setShift(s);
      setIncoming(h);
      setUsers(u);
      setLastSync(new Date());
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      refresh().then(() => setVersion((v) => v + 1)).catch(() => {});
    };
    const timer = setInterval(tick, LIVE_INTERVAL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh]);

  const departments = useMemo(
    () => [...new Set(users.map((u) => u.department).filter((d): d is string => !!d))].sort(),
    [users],
  );

  return (
    <AppDataContext.Provider value={{ shift, incoming, users, departments, loaded, refresh, version, lastSync }}>
      {children}
    </AppDataContext.Provider>
  );
}

export const useAppData = () => useContext(AppDataContext);
