import test from "node:test";
import assert from "node:assert/strict";
import { createElement as h, createContext, Fragment, memo, StrictMode, Component } from "react";
import { callable, elementAt, findSlot, nameOf, replaceAt } from "../src/client/app-tree.js";

/**
 * The tree walk, on the shapes real entry files render. Plain elements, no
 * renderer: before it mounts, a tree is data.
 */

const named = (name, render = (p) => p.children ?? null) => {
  const fn = (p) => render(p);
  Object.defineProperty(fn, "name", { value: name });
  return fn;
};

const App = named("App", () => null);
const QueryClientProvider = named("QueryClientProvider");
const BrowserRouter = named("BrowserRouter");
const RouterProvider = named("RouterProvider2"); // as prebundled by Vite
const ThemeProvider = named("ThemeProvider");
const Toaster = named("Toaster", () => null);
const ReactQueryDevtools = named("ReactQueryDevtools", () => null);
const Layout = named("Layout");
const Header = named("Header", () => null);

const slotName = (tree) => {
  const found = findSlot(tree);
  return found.kind === "none" ? null : nameOf(elementAt(tree, found.path).type);
};

test("bundler suffixes are dropped from names", () => {
  assert.equal(nameOf(RouterProvider), "RouterProvider");
  assert.equal(nameOf(memo(ThemeProvider)), "ThemeProvider");
  assert.equal(nameOf("div"), "div");
});

test("a bare <App /> is the slot, with nothing around it", () => {
  assert.deepEqual(findSlot(h(App)), { kind: "slot", path: [] });
});

test("descends through StrictMode and providers to the app", () => {
  const tree = h(
    StrictMode,
    null,
    h(QueryClientProvider, { client: {} }, h(BrowserRouter, null, h(App))),
  );
  assert.deepEqual(findSlot(tree), { kind: "slot", path: [-1, -1, -1] });
  assert.equal(slotName(tree), "App");
});

test("context providers count, in both React 18 and 19 forms", () => {
  const Ctx = createContext(null);
  assert.equal(slotName(h(Ctx.Provider, { value: 1 }, h(App))), "App");
});

test("siblings beside the app are kept, not mistaken for it", () => {
  const tree = h(QueryClientProvider, null, h(Toaster), h(App), h(ReactQueryDevtools));
  const found = findSlot(tree);
  assert.deepEqual(found, { kind: "slot", path: [1] });

  const swapped = replaceAt(tree, found.path, h("main", { id: "preview" }));
  const kids = swapped.props.children;
  assert.equal(kids.length, 3);
  assert.equal(kids[0].type, Toaster);
  assert.equal(kids[1].props.id, "preview");
  assert.equal(kids[2].type, ReactQueryDevtools);
});

test("with several children, the one provider among them leads on", () => {
  const tree = h(Fragment, null, h(Toaster), h(ThemeProvider, null, h(App)));
  assert.equal(slotName(tree), "App");
});

test("a childless RouterProvider is a leaf to replace, not a slot to fill", () => {
  const tree = h(ThemeProvider, null, h(RouterProvider, { router: {} }));
  assert.deepEqual(findSlot(tree), { kind: "leaf", path: [-1] });
});

test("an ordinary component stops the walk, so app chrome is never kept", () => {
  const tree = h(Layout, null, h(Header), h("main"));
  assert.deepEqual(findSlot(tree), { kind: "slot", path: [] });
  assert.equal(findSlot(h("div", null, h(App))).path.length, 0);
});

test("anything that is not an element has no slot", () => {
  for (const value of [null, undefined, "text", 3, [h(App)]]) {
    assert.equal(findSlot(value).kind, "none");
  }
});

test("replacing keeps every provider's props, by identity", () => {
  const client = { id: "query-client" };
  const tree = h(StrictMode, null, h(QueryClientProvider, { client }, h(App)));
  const out = replaceAt(tree, findSlot(tree).path, h("section"));
  assert.equal(out.type, StrictMode);
  assert.equal(out.props.children.props.client, client);
  assert.equal(out.props.children.props.children.type, "section");
  // The original is untouched.
  assert.equal(tree.props.children.props.children.type, App);
});

test("only plain function components can be called", () => {
  class Klass extends Component {
    render() {
      return null;
    }
  }
  assert.equal(callable(h(App)), App);
  assert.equal(callable(h(memo(App))), App);
  assert.equal(callable(h(Klass)), null);
  assert.equal(callable(h("div")), null);
});
