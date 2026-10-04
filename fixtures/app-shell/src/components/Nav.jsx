import { NavLink, useLocation } from "react-router-dom";

/** Needs a router and nothing else. */
export function Nav() {
  const { pathname } = useLocation();
  return (
    <nav data-testid="nav" style={{ display: "flex", gap: 12 }}>
      <NavLink to="/">Home</NavLink>
      <NavLink to="/settings">Settings</NavLink>
      <span style={{ opacity: 0.6 }}>at {pathname}</span>
    </nav>
  );
}
