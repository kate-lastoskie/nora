"use client";

import { Nora } from "vite-plugin-nora/embed";
import { AccentBadge, AccentContext, Card, Columns, Toast } from "./demo.jsx";

function Providers({ children }) {
  return <AccentContext.Provider value={{ color: "#b58900" }}>{children}</AccentContext.Provider>;
}

export function NoraDev() {
  return <Nora components={{ Card, Toast, AccentBadge, Columns }} wrapper={Providers} />;
}
