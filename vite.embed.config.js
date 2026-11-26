import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Builds `vite-plugin-nora/embed` into one plain ES module, dist/embed.js.
 *
 * The CLI ships raw source because the user's own Vite compiles it. The embed
 * can't: Next.js (and most bundlers) will not compile JSX inside node_modules,
 * so it gets a built file — JSX compiled, CSS inlined as strings, everything of
 * nora's bundled in.
 *
 * React stays external, so the app's one copy is the one used. Two copies would
 * break hooks, and the portal needs the very React that rendered `<Nora>`.
 */
export default defineConfig({
  plugins: [react()],
  // A library, not an app: no public dir to copy, nothing to serve.
  publicDir: false,
  build: {
    outDir: path.join(here, "dist"),
    emptyOutDir: true,
    target: "es2020",
    minify: false,
    sourcemap: true,
    lib: {
      entry: path.join(here, "src/embed.jsx"),
      formats: ["es"],
      fileName: () => "embed.js",
    },
    rollupOptions: {
      external: (id) => /^react(-dom)?(\/|$)/.test(id),
      output: {
        // Lets a Next.js server component import it and render it directly.
        // Rollup drops module-level directives from bundled modules, so it is
        // put back on the bundle as a whole.
        banner: '"use client";',
      },
    },
  },
});
