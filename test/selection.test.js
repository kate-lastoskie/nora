import test from "node:test";
import assert from "node:assert/strict";
import { resolveSelection } from "../src/client/selection.js";

const e = (file, exportName, extra = {}) => ({
  id: `${file}#${exportName}`,
  file,
  exportName,
  unsupported: null,
  ...extra,
});

const entries = [
  e("src/a/Card.jsx", "Card"),
  e("src/a/Card.jsx", "default"),
  e("src/a/Aside.jsx", "Broken", { unsupported: "no" }),
  e("src/a/Aside.jsx", "Aside"),
];

test("an exact id is kept", () => {
  assert.equal(resolveSelection(entries, "src/a/Card.jsx#Card"), "src/a/Card.jsx#Card");
});

test("an id that no longer exists resolves to nothing", () => {
  assert.equal(resolveSelection(entries, "src/a/Card.jsx#Gone"), null);
  assert.equal(resolveSelection(entries, null), null);
});

test("a bare file means its default export first", () => {
  assert.equal(resolveSelection(entries, "src/a/Card.jsx"), "src/a/Card.jsx#default");
});

test("without a default, the first component that can render", () => {
  assert.equal(resolveSelection(entries, "src/a/Aside.jsx"), "src/a/Aside.jsx#Aside");
});

test("a file with no entries resolves to nothing", () => {
  assert.equal(resolveSelection(entries, "src/a/Missing.jsx"), null);
});

/**
 * The URL half. The embed shares its page with another app, so it keeps its
 * selection under its own name and must leave everything else in the URL —
 * and in the history entry — exactly as it found it.
 */
function stubUrl(href, state = null) {
  const replaced = [];
  globalThis.location = /** @type {any} */ ({ href, search: new URL(href).search });
  globalThis.history = /** @type {any} */ ({
    state,
    replaceState: (s, _t, url) => replaced.push({ state: s, url: String(url) }),
  });
  return replaced;
}

test("the CLI reads and writes ?c=", async () => {
  const { readSelectionFromUrl, writeSelectionToUrl } = await import("../src/client/selection.js");
  const replaced = stubUrl("http://localhost:5199/?c=src%2FCard.jsx%23Card");
  assert.equal(readSelectionFromUrl(), "src/Card.jsx#Card");
  writeSelectionToUrl("src/Toast.jsx#Toast");
  assert.equal(new URL(replaced[0].url).searchParams.get("c"), "src/Toast.jsx#Toast");
});

test("another parameter name leaves the page's own query alone", async () => {
  const { readSelectionFromUrl, writeSelectionToUrl } = await import("../src/client/selection.js");
  const replaced = stubUrl("http://app.test/dashboard?c=7&tab=billing&nora=Card");
  assert.equal(readSelectionFromUrl("nora"), "Card");

  writeSelectionToUrl("Toast", "nora");
  const url = new URL(replaced[0].url);
  assert.equal(url.pathname, "/dashboard");
  assert.equal(url.searchParams.get("nora"), "Toast");
  assert.equal(url.searchParams.get("c"), "7");
  assert.equal(url.searchParams.get("tab"), "billing");

  writeSelectionToUrl(null, "nora");
  const cleared = new URL(replaced[1].url);
  assert.equal(cleared.searchParams.has("nora"), false);
  assert.equal(cleared.searchParams.get("c"), "7");
});

test("the history entry's state survives a selection change", async () => {
  const { writeSelectionToUrl } = await import("../src/client/selection.js");
  const routerState = { __NA: true, tree: ["page"] };
  const replaced = stubUrl("http://app.test/?nora=Card", routerState);
  writeSelectionToUrl("Toast", "nora");
  assert.equal(replaced[0].state, routerState);
});
