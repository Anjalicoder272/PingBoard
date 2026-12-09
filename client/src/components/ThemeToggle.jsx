import { useTheme } from "../lib/theme.jsx";
import { MoonIcon, SunIcon } from "./Icons.jsx";

export default function ThemeToggle({ className = "" }) {
  const { theme, choose } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className={`btn btn-ghost btn-icon ${className}`}
      onClick={() => choose(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
