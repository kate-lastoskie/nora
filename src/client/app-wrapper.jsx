import { Component, useEffect, useState } from "react";
import { captured } from "./capture.js";
import { callable, elementAt, findSlot, replaceAt } from "./app-tree.js";

/**
 * The app's own providers, put around every preview without nora.config.
 *
 * How it gets them: the frame imports the app's entry file, whose `react-dom`
 * import the plugin has pointed at capture.js. The entry runs as it would in
 * the real app (creating its QueryClient, its store, its i18n instance) and
 * hands its tree to a `render` that only records it. That tree, with the
 * previewed component in place of <App />, is the wrapper.
 *
 * Two levels are read. The first is the entry's own tree. The second is the
 * top of <App /> itself, because plenty of apps keep their providers there and
 * leave the entry as `render(<App />)`. That level can only be read by calling
 * App, so it is tried once and dropped, quietly, if App turns out to have no
 * providers at its top or throws without its real surroundings.
 */

/** How long an entry gets to call render. MSW and friends await before it. */
const RENDER_TIMEOUT = 4000;

/**
 * @param {{ load: (() => Promise<unknown>) | null, Router: any }} app
 * @returns {Promise<null | ((props: { children: any }) => any)>}
 */
export async function loadAppWrapper({ load, Router }) {
  if (!load) return null;
  try {
    await load();
  } catch (err) {
    console.warn(
      "[nora] Your app's entry file threw while loading, so previews are not wrapped in its providers.",
      err,
    );
    return null;
  }
  const tree = await Promise.race([
    captured,
    new Promise((resolve) => setTimeout(() => resolve(null), RENDER_TIMEOUT)),
  ]);
  if (!tree) {
    console.warn(
      `[nora] Your app's entry file did not call render within ${RENDER_TIMEOUT / 1000}s, so previews are not wrapped in its providers.`,
    );
    return null;
  }
  return buildAppWrapper(tree, Router);
}

/**
 * Stand in for a router nora had to remove. A `<RouterProvider>` renders the
 * routes, which are the app, so it can't stay. A memory router keeps `Link`,
 * `useNavigate` and friends working inside the preview.
 *
 * @param {any} Router
 * @param {any} children
 */
const routed = (Router, children) => (Router ? <Router>{children}</Router> : children);

/**
 * @param {any} tree
 * @param {any} Router MemoryRouter from the project's react-router, or null
 * @returns {null | ((props: { children: any }) => any)}
 */
export function buildAppWrapper(tree, Router) {
  const outer = findSlot(tree);
  if (outer.kind === "none") return null;

  if (outer.kind === "leaf") {
    return function AppWrapper({ children }) {
      return replaceAt(tree, outer.path, routed(Router, children));
    };
  }

  const app = elementAt(tree, outer.path);
  const call = callable(app);
  if (!call && !outer.path.length) return null;

  return function AppWrapper({ children }) {
    const [deep, setDeep] = useState(Boolean(call));
    const inner = deep ? (
      <ProbeBoundary onFail={() => setDeep(false)}>
        <AppProbe app={app} call={call} Router={Router} onEmpty={() => setDeep(false)}>
          {children}
        </AppProbe>
      </ProbeBoundary>
    ) : (
      children
    );
    return replaceAt(tree, outer.path, inner);
  };
}

/**
 * Renders App's own output with the preview where its content was.
 *
 * @param {{ app: any, call: (props: any) => any, Router: any, onEmpty: () => void, children: any }} props
 */
function AppProbe({ app, call, Router, onEmpty, children }) {
  const out = call(app.props);
  const found = findSlot(out);

  let result = children;
  let empty = false;
  if (found.kind === "leaf") result = replaceAt(out, found.path, routed(Router, children));
  else if (found.kind === "slot" && found.path.length)
    result = replaceAt(out, found.path, children);
  else empty = true;

  // Nothing at the top of App worth keeping: stop calling it, so its effects
  // stop running for a preview that gets nothing from them.
  useEffect(() => {
    if (empty) onEmpty();
  }, [empty, onEmpty]);

  return result;
}

/**
 * Catches App throwing when called outside its real surroundings. Errors from
 * the previewed component never reach here: nora's own boundary sits between.
 */
class ProbeBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.warn(
      "[nora] Could not read the providers inside <App />, using the ones around it.",
      error,
    );
    this.props.onFail();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
