import path from "node:path";
import fs from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { transform } from "esbuild";
import { init as initLexer, parse as lexParse } from "es-module-lexer";
import { listFiles, importUrl } from "./scan.js";

/**
 * Reading the app's own setup, so nora.config is an override rather than a
 * prerequisite.
 *
 * Everything a previewed component needs from its app is already written down
 * once, in the app's entry file: the global stylesheet it imports, and the
 * provider tree it renders around <App />. Asking for the same two things again
 * in nora.config was asking the user to keep a second copy in sync. This file
 * finds the entry and reads what it can without running it. The provider tree
 * is the half that cannot be read statically; the client captures that at
 * runtime (see client/shell.jsx).
 */

/** Where an entry lives when index.html does not say. Checked in order. */
const ENTRY_FALLBACKS = [
  "src/main.tsx",
  "src/main.jsx",
  "src/main.ts",
  "src/main.js",
  "src/index.tsx",
  "src/index.jsx",
  "src/index.ts",
  "src/index.js",
];

/** Stylesheets Vite can import, with or without a query on the end. */
const STYLE_RE = /\.(css|scss|sass|less|styl|stylus|pcss|postcss|sss)(\?.*)?$/i;

/**
 * Folders that usually hold a project's components, most specific first. The
 * first one that exists and has a component in it is where nora opens.
 */
const DIR_CANDIDATES = [
  "src/components",
  "components",
  "src/ui",
  "src/app/components",
  "app/components",
  "src/shared/components",
  "src/lib/components",
  "src",
];

/**
 * The module script an index.html loads, as a path relative to the root.
 *
 * Only the first local `type="module"` script counts. External scripts
 * (analytics, a CDN polyfill) are not the app.
 *
 * @param {string} html
 * @returns {string|null}
 */
export function entryFromHtml(html) {
  const tags = html.match(/<script\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    if (!/\btype\s*=\s*["']?module["']?/i.test(tag)) continue;
    const src = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!src || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(src)) continue;
    return src.replace(/^\.?\//, "").replace(/[?#].*$/, "");
  }
  return null;
}

/**
 * The app's entry file, absolute, or null.
 *
 * @param {string} root
 * @param {string|false} [override] `appEntry` from nora.config; false turns detection off
 * @returns {string|null}
 */
export function findAppEntry(root, override) {
  if (override === false) return null;
  if (typeof override === "string") {
    const full = path.resolve(root, override);
    return existsSync(full) ? full : null;
  }

  const html = path.join(root, "index.html");
  if (existsSync(html)) {
    const rel = entryFromHtml(readFileSync(html, "utf8"));
    if (rel) {
      const full = path.resolve(root, rel);
      if (existsSync(full)) return full;
    }
  }

  for (const rel of ENTRY_FALLBACKS) {
    const full = path.join(root, rel);
    if (existsSync(full)) return full;
  }
  return null;
}

/** The imports an entry renders with. Pointed at capture.js, in that file only. */
const RENDER_MODULES = new Set(["react-dom", "react-dom/client"]);

/**
 * Lex a file's imports. esbuild strips types and JSX first, since
 * es-module-lexer reads neither.
 *
 * @param {string} file absolute path
 * @returns {Promise<{ code: string, imports: readonly any[] } | null>}
 */
async function lexFile(file) {
  const source = await fs.readFile(file, "utf8");
  const ext = path.extname(file).slice(1);
  const loader = ext === "tsx" || ext === "ts" || ext === "jsx" ? ext : "jsx";
  try {
    const { code } = await transform(source, { loader, format: "esm", jsx: "automatic" });
    await initLexer;
    const [imports] = lexParse(code, file);
    return { code, imports };
  } catch {
    return null;
  }
}

/**
 * What an entry file imports that nora cares about.
 *
 * `styles` is its bare `import "./x.css"` lines, in order. Side-effect imports
 * only: `import styles from "./x.module.css"` binds a name, so the file uses it
 * for class names rather than global styles.
 *
 * `renders` is whether it imports react-dom itself. Capturing the tree depends
 * on that: an entry that hands off to a `bootstrap.js` would mount the real app
 * from there, so nora does not try.
 *
 * @param {string} file absolute path
 * @returns {Promise<{ styles: string[], renders: boolean }>}
 */
export async function readEntry(file) {
  const lexed = await lexFile(file);
  if (!lexed) return { styles: [], renders: false };

  const styles = [];
  let renders = false;
  for (const imp of lexed.imports) {
    const spec = imp.n;
    if (!spec) continue;
    if (RENDER_MODULES.has(spec) && imp.d === -1) renders = true;
    if (!STYLE_RE.test(spec)) continue;
    // A static import's statement runs from `ss` to `se`. No binding means
    // nothing sits between `import` and the quote.
    if (/^import\s*["']/.test(lexed.code.slice(imp.ss, imp.se))) styles.push(spec);
  }
  return { styles, renders };
}

/**
 * Point a module's static `react-dom` imports at `target`.
 *
 * Runs on the entry file after Vite has compiled it to plain JS, so the lexer
 * can read it directly. Returns null when there was nothing to rewrite.
 *
 * @param {string} code
 * @param {string} target
 * @returns {Promise<string|null>}
 */
export async function rewriteRenderImports(code, target) {
  await initLexer;
  const [imports] = lexParse(code);
  let out = "";
  let last = 0;
  for (const imp of imports) {
    if (imp.d !== -1 || !imp.n || !RENDER_MODULES.has(imp.n)) continue;
    out += code.slice(last, imp.s) + target;
    last = imp.e;
  }
  return last ? out + code.slice(last) : null;
}

/**
 * Turn a specifier written in `fromFile` into one the registry can import.
 * Relative paths become root-relative URLs; bare and aliased ones ("@/index.css",
 * "some-package/styles.css") are left for the project's own resolver.
 *
 * @param {string} root
 * @param {string} fromFile absolute
 * @param {string} spec
 */
export function toImportSpecifier(root, fromFile, spec) {
  if (!spec.startsWith(".")) return spec;
  return urlFor(root, path.resolve(path.dirname(fromFile), spec.replace(/[?#].*$/, "")));
}

/**
 * The URL the browser imports an absolute file by.
 *
 * @param {string} root
 * @param {string} abs
 */
export function urlFor(root, abs) {
  return importUrl(root, abs, path.relative(root, abs).split(path.sep).join("/"));
}

/**
 * The folder to open when nobody said which: the first conventional components
 * folder that exists and holds at least one component.
 *
 * @param {string} root
 * @returns {Promise<string|null>}
 */
export async function guessDefaultDir(root) {
  for (const rel of DIR_CANDIDATES) {
    const full = path.join(root, rel);
    if (!existsSync(full)) continue;
    const files = await listFiles({ dir: full });
    if (files.length) return rel;
  }
  return null;
}

/**
 * Everything nora can learn about the app before anything runs.
 *
 * @param {string} root
 * @param {object} [opts]
 * @param {string|false} [opts.appEntry] nora.config override
 * @returns {Promise<{ entry: string|null, entryUrl: string|null, styles: string[], renders: boolean }>}
 */
export async function detectApp(root, { appEntry } = {}) {
  const entry = findAppEntry(root, appEntry);
  if (!entry) return { entry: null, entryUrl: null, styles: [], renders: false };

  const { styles, renders } = await readEntry(entry);
  return {
    entry,
    entryUrl: urlFor(root, entry),
    styles: styles.map((spec) => toImportSpecifier(root, entry, spec)),
    renders,
  };
}
