import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { entries, config } from "virtual:nora/registry";
// The app's global styles and, when nora can read them, its entry file. Imported
// here and nowhere else: the shell is nora's chrome and should not wear the
// app's CSS.
import * as app from "virtual:nora/app";
import { Preview } from "./canvas/Preview.jsx";
import { loadAppWrapper } from "./app-wrapper.jsx";
import { matchChord } from "./chords.js";
import { CHANNEL } from "./core/preview-host.js";
import "./frame.css";

/**
 * Whether to read the app's providers from its entry file. An explicit
 * `wrapper` in nora.config wins outright, since the author said exactly what
 * they wanted. (`appEntry: false` never gets this far: the plugin leaves
 * `load` null.)
 */
const READ_APP = Boolean(app.load) && !config?.wrapper;

/**
 * The document inside the iframe. It holds the whole render path — the config
 * wrapper, the error boundary, and the component — so that everything the
 * component can observe about its environment (viewport width, media queries,
 * `vw` units, `window.innerWidth`) is the size the toolbar asked for.
 *
 * The shell talks to it over postMessage rather than by swapping the iframe
 * src, so switching components does not tear down and rebuild the document.
 */
function Frame() {
  const [selectedId, setSelectedId] = useState(null);
  const [theme, setTheme] = useState("light");
  // undefined while the entry is still being read, null when there is none.
  const [appWrapper, setAppWrapper] = useState(READ_APP ? undefined : null);

  useEffect(() => {
    if (!READ_APP) return;
    let live = true;
    loadAppWrapper(app).then((found) => {
      // A component is stored in state, so it has to go in through the
      // updater form or React would call it as one.
      if (live) setAppWrapper(() => found);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const onMessage = (event) => {
      if (event.origin !== location.origin) return;
      const msg = event.data;
      if (!msg || msg.source !== CHANNEL) return;
      if (msg.type === "select") {
        setSelectedId(msg.id ?? null);
        if (msg.theme) setTheme(msg.theme);
      }
    };
    window.addEventListener("message", onMessage);

    // Clicking anything in the preview moves focus into this iframe, and from
    // then on every keystroke lands here instead of on the shell — so ⌘K and
    // friends silently stop working the moment you interact with the component
    // you are inspecting. Forward the shortcuts we own back up.
    //
    // Deliberately narrow: only our own chords. Plain keys stay in the frame so
    // a previewed text field, slider, or menu still behaves normally.
    const onKey = (event) => {
      const chord = matchChord(event);
      if (!chord) return;
      event.preventDefault();
      window.parent?.postMessage({ source: CHANNEL, type: "shortcut", chord }, location.origin);
    };
    window.addEventListener("keydown", onKey);

    // Tell the shell we are mounted and ready to be told what to render.
    // The shell also posts on iframe load, so this is belt and braces for HMR.
    window.parent?.postMessage({ source: CHANNEL, type: "ready" }, location.origin);

    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // The one thing a previewed component can rely on: the active theme, named on
  // the root of the document it renders in. frame.css keys its own dark palette
  // off the same attribute, and so can yours.
  useEffect(() => {
    document.documentElement.dataset.noraTheme = theme;
  }, [theme]);

  const entry = entries.find((e) => e.id === selectedId) ?? null;
  if (!entry || appWrapper === undefined) return null;

  return <Preview entry={entry} wrapper={config?.wrapper ?? appWrapper} />;
}

createRoot(document.getElementById("nora-frame-root")).render(<Frame />);
