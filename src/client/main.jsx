import React from "react";
import { createRoot } from "react-dom/client";
import * as registry from "virtual:nora/registry";
import { NoraShell } from "./core/NoraShell.jsx";
import { createServerFrameHost } from "./core/preview-host.js";
import "./page.css";
import "./styles.css";

const previewHost = createServerFrameHost();

createRoot(document.getElementById("nora-root")).render(
  <React.StrictMode>
    <NoraShell
      entries={registry.entries}
      currentDir={registry.currentDir}
      entryId={registry.entryId}
      designId={registry.designId}
      config={registry.config}
      previewHost={previewHost}
    />
  </React.StrictMode>,
);
