/**
 * The entry nora reads instead of a nora.config. There is none in this fixture
 * on purpose: everything a component here needs is set up below or at the top
 * of <App />, the way a real app does it.
 *
 *   index.css            global styles, picked up as a side-effect import
 *   QueryClientProvider  around <App />, so read from this tree
 *   ThemeProvider        at the top of <App />, so read by calling App
 *   RouterProvider       inside <App />, swapped for a MemoryRouter
 */
import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "./App.jsx";

const queryClient = new QueryClient();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
