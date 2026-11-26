import { Fragment, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { NoraShell } from "./client/core/NoraShell.jsx";
import { createPortalFrameHost } from "./client/core/portal-frame-host.jsx";
import { OWN_STYLES_ATTR } from "./client/core/mirror-styles.js";
import { buildEntries, sameMap } from "./client/core/embed-entries.js";
import shellCss from "./client/styles.css?inline";
import frameCss from "./client/frame.css?inline";

/**
 * The query parameter the embed keeps its selection in. Longer than the CLI's
 * `?c=` because this page belongs to someone else's app, whose own parameters
 * it must not collide with.
 */
export const NORA_PARAM = "nora";

/**
 * The same entries for the same components, however often the map itself is
 * rebuilt. `components={{ Card, Toast }}` is a new object on every render of
 * the parent, and new entries would mean a new list for every consumer of it.
 *
 * @param {Record<string, unknown>} components
 */
function useStableEntries(components) {
  const [cache, setCache] = useState(() => ({
    map: components,
    entries: buildEntries(components),
  }));
  if (sameMap(cache.map, components)) return cache.entries;
  // React's sanctioned way to derive state from a changed prop: set it during
  // render, and it re-renders before anything is committed.
  const next = { map: components, entries: buildEntries(components) };
  setCache(next);
  return next.entries;
}

const noSubscription = () => () => {};
const onClient = () => true;
const onServer = () => false;

/** Put nora's chrome stylesheet on the page, once, however many `<Nora>`s mount. */
function useShellStyles() {
  useEffect(() => {
    if (document.querySelector(`style[${OWN_STYLES_ATTR}="shell"]`)) return;
    const style = document.createElement("style");
    style.setAttribute(OWN_STYLES_ATTR, "shell");
    style.textContent = shellCss;
    document.head.append(style);
    // Left in place on unmount: a second <Nora> may be using it, and an
    // unused stylesheet whose every rule is scoped to .nora-* costs nothing.
  }, []);
}

/**
 * nora, rendered by your app.
 *
 * The same bar, picker, viewports, Sweep, Copy findings and light/dark toggle
 * as the CLI, over your own page, for the components you hand it. Nothing is
 * scanned and no server is involved.
 *
 * It renders nothing on the server, and nothing until after hydration, so it
 * is safe in a Next.js client component. Render it only in development:
 *
 * ```jsx
 * {process.env.NODE_ENV === "development" && (
 *   <Nora components={{ Card, Toast }} wrapper={Providers} />
 * )}
 * ```
 *
 * @param {object} props
 * @param {Record<string, import("react").ComponentType<any>>} props.components
 *   What to preview, keyed by the name to list it under.
 * @param {import("react").ComponentType<{ children?: import("react").ReactNode }>} [props.wrapper]
 *   What to render around every previewed component: providers, a router, a
 *   theme. Anything above `<Nora>` in your tree reaches it too.
 * @param {boolean} [props.defaultOpen] Open the bar on load. Otherwise nora
 *   starts as a small button in the corner; ⌘K or a click opens it.
 * @returns {import("react").ReactElement | null}
 */
export function Nora({ components, wrapper = Fragment, defaultOpen = false }) {
  // Nothing on the server and nothing during hydration: the shell reads
  // storage and the URL as it starts, and the server has neither. This is
  // false for both, and true from the first render after.
  const inBrowser = useSyncExternalStore(noSubscription, onClient, onServer);
  // A link that names a component should land on it, open. Read once: later
  // changes to defaultOpen don't reopen a bar someone has shut.
  const [startOpen] = useState(
    () =>
      defaultOpen ||
      (typeof location !== "undefined" && new URLSearchParams(location.search).has(NORA_PARAM)),
  );
  useShellStyles();

  const entries = useStableEntries(components);
  const { host, PortalPreview } = useMemo(() => createPortalFrameHost({ frameCss }), []);

  if (!inBrowser) return null;

  return (
    <>
      <NoraShell
        entries={entries}
        currentDir={null}
        entryId={entries[0]?.id ?? null}
        designId={null}
        config={{}}
        previewHost={host}
        urlParam={NORA_PARAM}
        folders={false}
        overlay
        defaultExpanded={startOpen}
      />
      <PortalPreview entries={entries} wrapper={wrapper} />
    </>
  );
}
