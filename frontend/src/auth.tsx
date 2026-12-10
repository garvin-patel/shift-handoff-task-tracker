import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api, setUnauthorizedHandler, tokenStore, type Session } from "./api/client";
import type { User } from "./types";

interface AuthContextValue {
  user: User | null;
  isSupervisor: boolean;
  login: (email: string, password: string) => Promise<void>;
  // Saves a session from sign-up or a password reset, which also log you in.
  startSession: (session: Session) => void;
  // Replaces the signed-in user after they change their own settings.
  updateUser: (user: User) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // False until we've checked whether a saved token is still valid.
  const [ready, setReady] = useState(!tokenStore.get());

  const logout = () => {
    tokenStore.clear();
    setUser(null);
  };

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!tokenStore.get()) return;
    api
      .me()
      .then(setUser)
      .catch(logout)
      .finally(() => setReady(true));
  }, []);

  const startSession = (session: Session) => {
    tokenStore.set(session.access_token);
    setUser(session.user);
  };

  const login = async (email: string, password: string) => startSession(await api.login(email, password));

  if (!ready) return <div className="splash" aria-label="Loading" />;
  return (
    <AuthContext.Provider value={{ user, isSupervisor: user?.role === "supervisor", login, startSession, updateUser: setUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

export function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  return useAuth().user ? <>{children}</> : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}
