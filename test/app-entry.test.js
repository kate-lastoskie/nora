import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPreviewServer } from "../src/server/create-server.js";

/**
 * The server half of reading an app's entry, against a real Vite server: what
 * the frame is handed, and what the entry file turns into on the way.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const SHELL = path.resolve(here, "../fixtures/app-shell");
const DEMO = path.resolve(here, "../fixtures/demo-app");

async function withServer(opts, fn) {
  const { server, url, describe } = await createPreviewServer({ port: 5390, ...opts });
  const deps = new Set();
  try {
    const get = async (p) => {
      const text = await (await fetch(url + p)).text();
      for (const dep of text.match(/\/node_modules\/\.vite\/deps\/[^"']+/g) ?? []) deps.add(dep);
      return text;
    };
    await fn({ get, describe });
  } finally {
    // The requests above set Vite's dep optimizer going, and closing the
    // server mid-run leaves close() waiting on it for good. A prebundled dep
    // is only served once that run is done, so fetching them is the wait.
    await Promise.all([...deps].map((dep) => fetch(url + dep).then((r) => r.text())));
    await server.close();
  }
}

const APP_MODULE = "/@id/__x00__virtual:nora/app";

test("an app with an entry gets its styles, its entry and a router", async () => {
  await withServer({ root: SHELL }, async ({ get, describe }) => {
    const mod = await get(APP_MODULE);
    assert.match(mod, /import "\/src\/index\.css"/);
    assert.match(mod, /export const load = \(\) => import\("\/src\/main\.jsx"\)/);
    assert.match(mod, /MemoryRouter as Router/);

    const entry = await get("/src/main.jsx");
    assert.match(entry, /import \{ createRoot \} from "\/@fs\/[^"]*\/src\/client\/capture\.js"/);
    assert.doesNotMatch(entry, /react-dom/);

    // Nothing else in the project is rewritten.
    assert.doesNotMatch(await get("/src/App.jsx"), /capture\.js/);

    const found = await describe();
    assert.equal(found.entry, "src/main.jsx");
    assert.equal(found.providers, true);
    assert.equal(found.dir, "src/components");
    assert.equal(found.dirSource, "guessed");
  });
});

test("--no-app-entry leaves the entry alone", async () => {
  await withServer({ root: SHELL, readApp: false }, async ({ get, describe }) => {
    assert.match(await get(APP_MODULE), /export const load = null/);
    assert.match(await get("/src/main.jsx"), /react-dom/);
    assert.equal((await describe()).entry, null);
  });
});

test("a wrapper in nora.config wins over the entry", async () => {
  await withServer({ root: DEMO }, async ({ get, describe }) => {
    assert.match(await get(APP_MODULE), /export const load = null/);
    const found = await describe();
    assert.equal(found.wrapper, true);
    assert.equal(found.dir, "src/components");
    assert.equal(found.dirSource, "config");
  });
});
