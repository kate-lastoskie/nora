import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");

// A host app that renders <Nora> itself. The embed is imported by its public
// name, pointed at the source, so this exercises it the way an app would
// without a build step in between.
export default defineConfig({
  root: here,
  plugins: [react()],
  resolve: {
    alias: { "vite-plugin-nora/embed": path.join(repo, "src/embed.jsx") },
  },
  server: { port: 5198, fs: { allow: [repo] } },
});
