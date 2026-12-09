import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { flushSync } from "react-dom";

const ThemeContext = createContext(null);
const KEY = "pb-theme";
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

function resolve(pref) {
  if (pref === "light" || pref === "dark") return pref;
  return media().matches ? "dark" : "light";
}

// Flip the theme in one frame: transitions off, set the attribute, force a style flush, transitions back on.
function paintTheme(next) {
  const root = document.documentElement;
  if (root.dataset.theme === next) return;
  root.classList.add("theme-switching");
  root.dataset.theme = next;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.setAttribute("content", next === "dark" ? "#151412" : "#f4f2ec");
  });
  void getComputedStyle(root).backgroundColor; // commit the new colours before re-enabling transitions
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
}

export function ThemeProvider({ children }) {
  const [pref, setPref] = useState(() => localStorage.getItem(KEY) || "system");
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || resolve(pref));

  // Follow the OS setting while the preference is "system".
  useEffect(() => {
    if (pref !== "system") return undefined;
    const mq = media();
    const onChange = () => { const next = resolve("system"); paintTheme(next); setTheme(next); };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  const choose = useCallback((nextPref) => {
    if (nextPref === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, nextPref);
    const next = resolve(nextPref);
    // Colours and React state (the toggle icon) change together, synchronously, in the same frame.
    const commit = () => {
      paintTheme(next);
      flushSync(() => { setPref(nextPref); setTheme(next); });
    };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (document.startViewTransition && !reduced && document.documentElement.dataset.theme !== next) {
      document.startViewTransition(commit);
    } else {
      commit();
    }
  }, []);

  return <ThemeContext.Provider value={{ pref, theme, choose }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
