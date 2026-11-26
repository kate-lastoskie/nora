import { createContext, useContext } from "react";

export const ThemeContext = createContext(null);

export function Card() {
  return (
    <div className="card">
      <strong>Card</strong>
      <p>Styled by the host app&apos;s app.css.</p>
    </div>
  );
}

export function Toast() {
  return <div className="toast">Saved.</div>;
}

/** Throws without its provider, so the wrapper is what makes it render. */
export function ThemedBadge() {
  const theme = useContext(ThemeContext);
  return <span className="card">Accent from context: {theme.accent}</span>;
}

export function Columns() {
  return (
    <div className="columns">
      <div className="card">One</div>
      <div className="card">Two</div>
      <div className="card">Three</div>
    </div>
  );
}
