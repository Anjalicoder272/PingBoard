import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "./api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api("/api/auth/me")
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener("pb:unauthorized", onUnauthorized);
    return () => window.removeEventListener("pb:unauthorized", onUnauthorized);
  }, []);

  const login = useCallback(async (email, password) => {
    const d = await api("/api/auth/login", { method: "POST", body: { email, password } });
    setUser(d.user);
  }, []);

  const signup = useCallback(async (name, email, password) => {
    const d = await api("/api/auth/signup", { method: "POST", body: { name, email, password } });
    setUser(d.user);
  }, []);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, setUser, loading, login, signup, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
