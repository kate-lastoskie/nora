"use client";

import { createContext, useContext } from "react";

export const AccentContext = createContext(null);

export function Card() {
  return (
    <div className="card">
      <strong>Card</strong>
      <p>Styled by the app&apos;s globals.css.</p>
    </div>
  );
}

export function Toast() {
  return <div className="toast">Saved.</div>;
}

/** Throws without its provider, so only the wrapper makes it render. */
export function AccentBadge() {
  const accent = useContext(AccentContext);
  return <span className="card">Accent from context: {accent.color}</span>;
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
