import { createContext, useContext, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "./auth.jsx";

// One Socket.io connection per signed-in session; components subscribe to "monitor:update" events.
const LiveContext = createContext(null);

export function LiveProvider({ children }) {
  const { user } = useAuth();
  const listeners = useRef(new Set());
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!user) return undefined;
    const socket = io({ withCredentials: true, transports: ["websocket", "polling"] });
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("monitor:update", (payload) => listeners.current.forEach((fn) => fn(payload)));
    return () => {
      socket.close();
      setConnected(false);
    };
  }, [user]);

  const value = useRef({
    subscribe(fn) {
      listeners.current.add(fn);
      return () => listeners.current.delete(fn);
    },
  }).current;

  return <LiveContext.Provider value={{ ...value, connected }}>{children}</LiveContext.Provider>;
}

export function useLive(handler) {
  const ctx = useContext(LiveContext);
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => ctx.subscribe((p) => ref.current(p)), [ctx]);
  return ctx.connected;
}
