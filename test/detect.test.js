import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  detectApp,
  entryFromHtml,
  findAppEntry,
  guessDefaultDir,
  readEntry,
  rewriteRenderImports,
} from "../src/server/detect.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SHELL = path.resolve(here, "../fixtures/app-shell");
const DEMO = path.resolve(here, "../fixtures/demo-app");

async function tempProject(files) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nora-detect-"));
  for (const [rel, body] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await fs.writeFile(path.join(dir, rel), body);
  }
  return dir;
}

test("the entry is the first local module script in index.html", () => {
  assert.equal(
    entryFromHtml('<script type="module" src="/src/main.tsx"></script>'),
    "src/main.tsx",
  );
  assert.equal(
    entryFromHtml(
      '<script src="https://cdn.example/x.js" type="module"></script><script type=module src="./src/app.jsx?v=2"></script>',
    ),
    "src/app.jsx",
  );
  assert.equal(entryFromHtml('<script src="/legacy.js"></script>'), null);
});

test("finds the fixture's entry through its index.html", () => {
  assert.equal(findAppEntry(SHELL), path.join(SHELL, "src/main.jsx"));
});

test("falls back to src/main when there is no index.html", async () => {
  const dir = await tempProject({ "src/main.tsx": "export {}" });
  assert.equal(findAppEntry(dir), path.join(dir, "src/main.tsx"));
});

test("appEntry in nora.config overrides, and false turns it off", () => {
  assert.equal(findAppEntry(SHELL, false), null);
  assert.equal(findAppEntry(SHELL, "src/App.jsx"), path.join(SHELL, "src/App.jsx"));
  assert.equal(findAppEntry(SHELL, "src/missing.jsx"), null);
  assert.equal(findAppEntry(DEMO), null);
});

test("reads global stylesheets, and skips CSS modules bound to a name", async () => {
  const dir = await tempProject({
    "src/main.tsx": [
      'import "./index.css";',
      'import "@fontsource/inter";',
      'import "../styles/theme.scss";',
      'import styles from "./App.module.css";',
      'import { createRoot } from "react-dom/client";',
      "const x: number = 1;",
      "createRoot(document.body).render(<div className={styles.a} />);",
    ].join("\n"),
  });
  const read = await readEntry(path.join(dir, "src/main.tsx"));
  assert.deepEqual(read, { styles: ["./index.css", "../styles/theme.scss"], renders: true });
});

test("an entry that renders elsewhere is not captured", async () => {
  const dir = await tempProject({ "src/main.js": 'import "./bootstrap.js";' });
  const read = await readEntry(path.join(dir, "src/main.js"));
  assert.equal(read.renders, false);
});

test("detectApp gives the browser root-relative URLs", async () => {
  const app = await detectApp(SHELL);
  assert.equal(app.entryUrl, "/src/main.jsx");
  assert.deepEqual(app.styles, ["/src/index.css"]);
  assert.equal(app.renders, true);
});

test("opens on the conventional components folder", async () => {
  assert.equal(await guessDefaultDir(SHELL), "src/components");
  assert.equal(await guessDefaultDir(DEMO), "src/components");
  const dir = await tempProject({ "components/.keep": "", "src/ui/Card.tsx": "export {}" });
  // `components` exists but is empty, so it is passed over.
  assert.equal(await guessDefaultDir(dir), "src/ui");
});

test("only static react-dom imports are pointed at the capture module", async () => {
  const code = [
    'import { createRoot } from "react-dom/client";',
    'import ReactDOM from "react-dom";',
    'import { useState } from "react";',
    'const later = import("react-dom");',
  ].join("\n");
  const out = await rewriteRenderImports(code, "/capture.js");
  assert.match(out, /from "\/capture\.js";\nimport ReactDOM from "\/capture\.js"/);
  assert.match(out, /from "react"/);
  assert.match(out, /import\("react-dom"\)/);
  assert.equal(await rewriteRenderImports('import "x";', "/capture.js"), null);
});
