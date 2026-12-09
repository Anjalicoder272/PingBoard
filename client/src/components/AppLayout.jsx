import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../lib/auth.jsx";
import { Logo, LogoutIcon, GlobeIcon } from "./Icons.jsx";
import ThemeToggle from "./ThemeToggle.jsx";
import Menu from "./Menu.jsx";

export default function AppLayout() {
  const { user, logout } = useAuth();
  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link to="/app" className="brand"><Logo /> Pingboard</Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/app" end>Monitors</NavLink>
            <NavLink to="/app/settings">Settings</NavLink>
          </nav>
          <div className="topbar-right">
            <a className="btn btn-ghost btn-sm" href={`/status/${user.statusSlug}`} target="_blank" rel="noreferrer">
              <GlobeIcon /> Status page
            </a>
            <ThemeToggle />
            <Menu label="Account">
              <div style={{ padding: "8px 10px 6px" }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{user.name}</div>
                <div className="muted truncate" style={{ fontSize: 13 }}>{user.email}</div>
              </div>
              <hr />
              <Link to="/app/settings" role="menuitem">Settings</Link>
              <button type="button" role="menuitem" onClick={logout}><LogoutIcon /> Log out</button>
            </Menu>
            <span className="sr-only">{initials}</span>
          </div>
        </div>
      </header>
      <main className="page">
        <div className="container">
          <Outlet />
        </div>
      </main>
    </>
  );
}
