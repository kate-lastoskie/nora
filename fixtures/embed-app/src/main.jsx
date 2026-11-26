import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Nora } from "vite-plugin-nora/embed";
import { Card, Columns, ThemeContext, ThemedBadge, Toast } from "./components.jsx";
import "./app.css";

function Providers({ children }) {
  return <ThemeContext.Provider value={{ accent: "#b58900" }}>{children}</ThemeContext.Provider>;
}

function App() {
  return (
    <main>
      <h1>A host app</h1>
      <p>Its own page. nora sits on top of it, in the corner, until opened.</p>
      <Card />
    </main>
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
    <Nora components={{ Card, Toast, ThemedBadge, Columns }} wrapper={Providers} />
  </StrictMode>,
);
