import { Fragment, Profiler, StrictMode, Suspense, cloneElement, isValidElement } from "react";

/**
 * Finding <App /> inside the tree an app renders, so a previewed component can
 * take its place.
 *
 * The tree is the element an entry file passes to `root.render(...)`, captured
 * before it mounts (see capture.js). Before mounting it is plain data, so it
 * can be walked and rebuilt with nothing running. The walk goes down through
 * wrappers, the things that provide context rather than draw anything, and
 * stops at the first element that is not one. That element is the app, and its
 * position is the slot.
 *
 * "Wrapper" is judged by name. That is a heuristic, and it is the right one
 * here: providers announce themselves (QueryClientProvider, BrowserRouter,
 * ThemeProvider, PersistGate), and when a guess is wrong the cost is a preview
 * with one provider too few or too many, never a crash, because the previewed
 * component sits under nora's own error boundary either way.
 *
 * No JSX in this file and no DOM, so the tests can run it in plain Node.
 */

/** Elements React itself defines that only ever wrap. */
const TRANSPARENT = new Set([Fragment, StrictMode, Suspense, Profiler]);

/** Names that mean "I provide context to my children". */
const WRAPPER_NAME =
  /(Providers?|Router|Theme|Store|Context|Intl|I18n|I18next|Boundary|Gate|Shell)$/;

/**
 * Children that sit beside the app rather than around it. Only consulted when a
 * wrapper has several children, to pick which one leads to the app; the others
 * are kept as they are.
 */
const SIBLING_NAME =
  /(Devtools|DevTools|Toaster|Toasts?|Sonner|Notifications?|Analytics|GlobalStyles?|CssBaseline|Helmet|Head|ScrollRestoration|Portal|Modals?)$/;

/** A router element that takes no children: there is nowhere to put the slot. */
const CHILDLESS_ROUTER = /Router(Provider)?$/;

const PROVIDER = Symbol.for("react.provider");
const CONTEXT = Symbol.for("react.context");
const MEMO = Symbol.for("react.memo");
const FORWARD_REF = Symbol.for("react.forward_ref");

/**
 * A readable name for an element type.
 *
 * Bundlers rename a function when two share a name in one chunk, by adding a
 * number: react-router-dom's prebundled `RouterProvider` is `RouterProvider2`.
 * The number is dropped so the name still says what the thing is.
 *
 * @param {any} type
 * @returns {string}
 */
export function nameOf(type) {
  return rawName(type).replace(/\d+$/, "");
}

/** @param {any} type @returns {string} */
function rawName(type) {
  if (typeof type === "string") return type;
  if (typeof type === "function") return type.displayName || type.name || "";
  if (type && typeof type === "object") {
    if (type.displayName) return type.displayName;
    if (type.$$typeof === MEMO) return rawName(type.type);
    if (type.$$typeof === FORWARD_REF) return type.render?.displayName || type.render?.name || "";
    // React 18 writes <Ctx.Provider> as its own type; React 19 lets the
    // context itself be rendered. Either way it is a provider.
    if (type.$$typeof === PROVIDER || type.$$typeof === CONTEXT) return "Context.Provider";
  }
  return "";
}

/** @param {any} el */
export function isWrapper(el) {
  if (!isValidElement(el)) return false;
  if (TRANSPARENT.has(/** @type {any} */ (el.type))) return true;
  if (typeof el.type === "string") return false;
  return WRAPPER_NAME.test(nameOf(el.type));
}

/**
 * The element children of an element, with their index in `props.children`.
 *
 * @param {any} el
 * @returns {{ index: number, el: any }[]}
 */
function elementChildren(el) {
  const kids = el.props?.children;
  if (Array.isArray(kids)) {
    return kids.map((k, index) => ({ index, el: k })).filter((k) => isValidElement(k.el));
  }
  return isValidElement(kids) ? [{ index: -1, el: kids }] : [];
}

/**
 * Where the app sits in a tree.
 *
 * - `slot`: `path` leads to the first non-wrapper element. An empty path means
 *   the tree *is* that element, so there was nothing around it.
 * - `leaf`: `path` leads to a wrapper with no children, a `<RouterProvider>`.
 *   Its context can't be kept, because the routes it renders are the app, so
 *   the caller swaps it for something that provides the same kind of context.
 * - `none`: not an element at all.
 *
 * Index -1 in a path means "the only child", which was not an array.
 *
 * @param {any} tree
 * @returns {{ kind: "slot" | "leaf" | "none", path: number[] }}
 */
export function findSlot(tree) {
  if (!isValidElement(tree)) return { kind: "none", path: [] };

  const path = [];
  let el = /** @type {any} */ (tree);
  for (;;) {
    if (!isWrapper(el)) return { kind: "slot", path };

    const kids = elementChildren(el);
    if (!kids.length) {
      return CHILDLESS_ROUTER.test(nameOf(el.type))
        ? { kind: "leaf", path }
        : { kind: "slot", path };
    }

    let next = kids[0];
    if (kids.length > 1) {
      const wrappers = kids.filter((k) => isWrapper(k.el));
      next =
        wrappers.length === 1
          ? wrappers[0]
          : (kids.find((k) => !SIBLING_NAME.test(nameOf(k.el.type))) ?? kids[0]);
    }
    path.push(next.index);
    el = next.el;
  }
}

/**
 * @param {any} tree
 * @param {number[]} path
 */
export function elementAt(tree, path) {
  let el = tree;
  for (const i of path) el = i === -1 ? el.props.children : el.props.children[i];
  return el;
}

/**
 * A copy of `tree` with the element at `path` replaced. Everything off the path
 * is reused as is, so a provider's props (a QueryClient, a store) are the same
 * objects the app created.
 *
 * @param {any} tree
 * @param {number[]} path
 * @param {any} replacement
 * @returns {any}
 */
export function replaceAt(tree, path, replacement) {
  if (!path.length) return replacement;
  const [i, ...rest] = path;
  const kids = tree.props.children;
  if (i === -1) return cloneElement(tree, undefined, replaceAt(kids, rest, replacement));
  // Spread rather than passed as an array, so React reads them as written in
  // place, the way the original JSX did, and does not ask for keys.
  return cloneElement(
    tree,
    undefined,
    ...kids.map((k, j) => (j === i ? replaceAt(k, rest, replacement) : k)),
  );
}

/**
 * How to call an element's component as a plain function, if it is one.
 *
 * Calling it during another component's render is what lets nora read the
 * providers at the top of <App /> as well as the ones around it: the hooks it
 * calls belong to whichever component is rendering, and they run in the same
 * order every time. Classes and forwardRef can't be called this way.
 *
 * @param {any} el
 * @returns {((props: any) => any) | null}
 */
export function callable(el) {
  if (!isValidElement(el)) return null;
  const type = /** @type {any} */ (el.type);
  if (typeof type === "function") return type.prototype?.isReactComponent ? null : type;
  if (type && type.$$typeof === MEMO && typeof type.type === "function") {
    return type.type.prototype?.isReactComponent ? null : type.type;
  }
  return null;
}
