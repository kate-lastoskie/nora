/**
 * The seam between nora's shell and whatever renders the component.
 *
 * The shell owns an iframe, because the iframe's real width is what makes
 * viewports, media queries and Sweep honest. What goes *into* that iframe, and
 * how the shell tells it what to show, is the host's business:
 *
 * - The CLI's host (below) loads `frame.html` from the dev server and talks to
 *   it over postMessage. The frame imports the registry and the app's providers
 *   itself.
 *
 * Sweep is not part of this. It measures through the iframe element — its
 * width and its `contentDocument` — which works the same for any same-origin
 * frame, so it stays in Viewport.
 *
 * Render errors are not part of it either: the frame catches them in its own
 * error boundary and shows them where the component would have been. The shell
 * never hears about them, and has never needed to.
 *
 * @typedef {"light" | "dark"} NoraTheme
 *
 * @typedef {object} PreviewConnection
 * @property {(id: string | null, theme: NoraTheme) => void} show
 *   Render this entry (or nothing) in this theme. Safe to call before the
 *   frame is ready: the latest call is replayed once it is.
 * @property {() => void} disconnect
 *
 * @typedef {object} PreviewHost
 * @property {string | undefined} src
 *   What the iframe loads. Undefined means `about:blank`.
 * @property {(frame: HTMLIFrameElement) => PreviewConnection} connect
 *   Called once the iframe is in the document.
 * @property {(onChord: (chord: import("../chords.js").Chord) => void) => () => void} onShortcut
 *   Chords pressed while focus is inside the preview, which the shell's own
 *   keydown listener cannot see. Returns an unsubscribe function.
 */

/** Marks nora's own messages, so the app's postMessage traffic is left alone. */
export const CHANNEL = "nora";

/**
 * The CLI's preview: `frame.html`, served by the dev server, spoken to over
 * postMessage. See frame.jsx for the other end of every message here.
 *
 * @param {object} [options]
 * @param {string} [options.src]
 * @returns {PreviewHost}
 */
export function createServerFrameHost({ src = "/__nora/frame" } = {}) {
  return {
    src,

    connect(frame) {
      /** @type {{ id: string | null, theme: NoraTheme } | null} */
      let latest = null;

      // Messages posted before the frame's script runs are simply lost, so
      // every state is sent again on the two signals that the frame can hear
      // it: its own "ready" (which also covers an HMR remount), and the
      // iframe's load event.
      const post = () => {
        if (!latest) return;
        frame.contentWindow?.postMessage(
          { source: CHANNEL, type: "select", id: latest.id, theme: latest.theme },
          location.origin,
        );
      };

      const onMessage = (event) => {
        if (event.origin !== location.origin) return;
        if (event.data?.source === CHANNEL && event.data.type === "ready") post();
      };

      window.addEventListener("message", onMessage);
      frame.addEventListener("load", post);

      return {
        show(id, theme) {
          latest = { id, theme };
          post();
        },
        disconnect() {
          window.removeEventListener("message", onMessage);
          frame.removeEventListener("load", post);
        },
      };
    },

    onShortcut(onChord) {
      // The frame already called preventDefault on its own event; there is
      // nothing to prevent here.
      const onMessage = (event) => {
        if (event.origin !== location.origin) return;
        const msg = event.data;
        if (msg?.source !== CHANNEL || msg.type !== "shortcut") return;
        onChord(msg.chord);
      };
      window.addEventListener("message", onMessage);
      return () => window.removeEventListener("message", onMessage);
    },
  };
}
