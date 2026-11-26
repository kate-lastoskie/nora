import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Preview } from "../canvas/Preview.jsx";
import { matchChord } from "../chords.js";
import { mirrorStyles } from "./mirror-styles.js";

/**
 * The embed's preview: a same-origin `about:blank` iframe that the host app's
 * own React tree renders into, through a portal.
 *
 * Why an iframe at all, when the component could simply render inline: the
 * iframe's real width is what the component sees. Media queries, `vw`, and
 * `window.innerWidth` inside it answer to the viewport the bar chose, which is
 * the whole point of viewports and Sweep. Inline, they would answer to the
 * browser window, and every breakpoint finding would be about the wrong width.
 *
 * Why a portal into it, rather than a second React root inside: the portal
 * keeps the component in the tree `<Nora>` was rendered in. Whatever providers
 * sit above `<Nora>` in the host app reach the component too, as does the
 * `wrapper` it was given — one React, one tree, no second copy of anything.
 *
 * The frame starts with no CSS, so the host page's stylesheets are mirrored in
 * (see mirror-styles.js), followed by nora's own frame.css, which supplies the
 * stage, the loading line and the error card.
 *
 * @param {object} options
 * @param {string} options.frameCss nora's frame stylesheet, as text.
 */
export function createPortalFrameHost({ frameCss }) {
  /** @type {{ mount: HTMLElement | null, id: string | null }} */
  let state = { mount: null, id: null };
  /** @type {Set<() => void>} */
  const watchers = new Set();
  /** @type {Set<(chord: import("../chords.js").Chord) => void>} */
  const chordListeners = new Set();

  const set = (patch) => {
    state = { ...state, ...patch };
    watchers.forEach((fn) => fn());
  };

  /** @type {import("./preview-host.js").PreviewHost} */
  const host = {
    // No src: the iframe is about:blank, and everything in it is put there.
    src: undefined,

    connect(frame) {
      /** @type {Document | null} */
      let doc = null;
      let theme = "light";
      /** @type {(() => void) | null} */
      let teardown = null;

      // Chords pressed while focus is inside the preview. Delivered straight
      // to the shell: the frame is same-origin, so no messages are needed.
      const onKey = (event) => {
        const chord = matchChord(event);
        if (!chord) return;
        event.preventDefault();
        chordListeners.forEach((fn) => fn(chord));
      };

      // Built whenever the frame has a document that isn't this one yet. That
      // happens once in most browsers. Firefox replaces the first about:blank
      // document when the frame finishes loading, which drops everything put
      // into it, so the load event builds it again in the new one.
      const build = () => {
        const next = frame.contentDocument;
        if (!next || next === doc) return;
        teardown?.();
        doc = next;

        const ownCss = doc.createElement("style");
        ownCss.textContent = frameCss;
        doc.head.append(ownCss);
        const mirror = mirrorStyles(document, doc, ownCss);

        const mount = doc.createElement("div");
        mount.id = "nora-frame-root";
        doc.body.append(mount);
        doc.documentElement.dataset.noraTheme = theme;

        const win = doc.defaultView;
        win?.addEventListener("keydown", onKey);

        teardown = () => {
          win?.removeEventListener("keydown", onKey);
          mirror.stop();
          mount.remove();
          ownCss.remove();
        };
        set({ mount });
      };

      build();
      frame.addEventListener("load", build);

      return {
        show(id, nextTheme) {
          theme = nextTheme;
          if (doc) doc.documentElement.dataset.noraTheme = theme;
          set({ id });
        },
        disconnect() {
          frame.removeEventListener("load", build);
          teardown?.();
          teardown = null;
          doc = null;
          set({ mount: null });
        },
      };
    },

    onShortcut(onChord) {
      chordListeners.add(onChord);
      return () => chordListeners.delete(onChord);
    },
  };

  const subscribe = (fn) => {
    watchers.add(fn);
    return () => watchers.delete(fn);
  };
  const read = () => state;

  /**
   * The portal itself. Rendered by `<Nora>`, beside the shell, so the
   * component sits in the host app's tree; it renders nothing until the shell
   * has connected a frame to put it in.
   *
   * @param {object} props
   * @param {import("virtual:nora/registry").NoraEntry[]} props.entries
   * @param {import("react").ComponentType<{ children?: import("react").ReactNode }>} [props.wrapper]
   */
  function PortalPreview({ entries, wrapper }) {
    const { mount, id } = useSyncExternalStore(subscribe, read, read);
    if (!mount) return null;
    const entry = entries.find((e) => e.id === id) ?? null;
    if (!entry) return null;
    return createPortal(<Preview entry={entry} wrapper={wrapper} />, mount);
  }

  return { host, PortalPreview };
}
