import * as ReactDOM from "react-dom";

/**
 * A stand-in for react-dom that records what the app renders instead of
 * rendering it.
 *
 * The plugin points the app entry's `react-dom` and `react-dom/client` imports
 * here, and only the entry's: every other file in the project, and nora's own
 * frame, still get the real thing. So when the entry runs `createRoot(el)
 * .render(<Providers><App /></Providers>)`, the element lands in `captured`
 * and nothing mounts. The frame then renders that same tree itself, with the
 * previewed component where <App /> was. See app-wrapper.jsx.
 *
 * Everything else react-dom exports (createPortal, flushSync) passes through,
 * named one by one: react-dom is CommonJS, and `export *` from CommonJS loses
 * its exports when Vite prebundles it.
 */

const base = /** @type {any} */ (ReactDOM).default ?? ReactDOM;

export const createPortal = base.createPortal;
export const flushSync = base.flushSync;
export const unstable_batchedUpdates = base.unstable_batchedUpdates;
export const findDOMNode = base.findDOMNode;
export const unmountComponentAtNode = base.unmountComponentAtNode;
export const preconnect = base.preconnect;
export const prefetchDNS = base.prefetchDNS;
export const preinit = base.preinit;
export const preinitModule = base.preinitModule;
export const preload = base.preload;
export const preloadModule = base.preloadModule;
export const requestFormReset = base.requestFormReset;
export const useFormState = base.useFormState;
export const useFormStatus = base.useFormStatus;
export const version = base.version;

/** @type {(tree: unknown) => void} */
let settle;

/** The first element the entry rendered. */
export const captured = new Promise((resolve) => {
  settle = resolve;
});

let taken = false;

/** @param {unknown} tree */
function take(tree) {
  if (taken) return;
  taken = true;
  settle(tree);
}

const root = { render: take, unmount() {} };

export function createRoot() {
  return root;
}

/**
 * @param {unknown} _container
 * @param {unknown} tree
 */
export function hydrateRoot(_container, tree) {
  take(tree);
  return root;
}

/** React 17's API, still common in older entries. @param {unknown} tree */
export function render(tree) {
  take(tree);
}

/** @param {unknown} tree */
export function hydrate(tree) {
  take(tree);
}

export default { ...base, createRoot, hydrateRoot, render, hydrate };
