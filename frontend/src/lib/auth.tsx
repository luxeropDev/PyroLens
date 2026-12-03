"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, refreshSession, setAccessToken, setSessionHint, setSessionLostHandler } from "./api";
import type { User } from "./types";

interface AuthValue {
  user: User | null;
  ready: boolean;
  offline: boolean;
  signIn: (path: "/auth/login" | "/auth/register", body: unknown) => Promise<void>;
  signOut: () => Promise<void>;
  clear: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const clear = useCallback(() => { setAccessToken(null); setSessionHint(false); setUser(null); }, []);

  useEffect(() => {
    setSessionLostHandler(clear);
    refreshSession().then(setUser).catch(() => setOffline(true)).finally(() => setReady(true));
  }, [clear]);

  const value = useMemo<AuthValue>(() => ({
    user, ready, offline, clear,
    async signIn(path, body) {
      const data = await api<{ access_token: string; user: User }>(path, { method: "POST", body, auth: false });
      setAccessToken(data.access_token);
      setSessionHint(true);
      setUser(data.user);
    },
    async signOut() {
      try { await api("/auth/logout", { method: "POST", auth: false }); } finally { clear(); }
    },
  }), [user, ready, offline, clear]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider отсутствует");
  return value;
}
export const canWrite = (user: User | null) => user?.role === "ADMIN" || user?.role === "ANALYST";
