import test from "node:test";
import assert from "node:assert/strict";
import { CHANNEL, createServerFrameHost } from "../src/client/core/preview-host.js";

/**
 * The CLI's preview host has no React in it, so the whole postMessage protocol
 * can be driven with a stub window and a stub iframe. The other end of every
 * message is frame.jsx.
 */

const ORIGIN = "http://localhost:5199";

function stubWindow() {
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();
  globalThis.location = /** @type {any} */ ({ origin: ORIGIN });
  globalThis.window = /** @type {any} */ ({
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => listeners.get(type)?.delete(fn),
  });
  return {
    /** Deliver a message as if posted by a window at `origin`. */
    receive(data, origin = ORIGIN) {
      for (const fn of listeners.get("message") ?? []) fn({ data, origin });
    },
    count: (type) => listeners.get(type)?.size ?? 0,
  };
}

function stubFrame() {
  const posted = [];
  /** @type {Set<Function>} */
  const onLoad = new Set();
  const frame = {
    contentWindow: { postMessage: (data, origin) => posted.push({ data, origin }) },
    addEventListener: (type, fn) => type === "load" && onLoad.add(fn),
    removeEventListener: (type, fn) => type === "load" && onLoad.delete(fn),
  };
  return {
    frame: /** @type {any} */ (frame),
    posted,
    load: () => onLoad.forEach((fn) => fn()),
    loadListeners: () => onLoad.size,
  };
}

test("loads the dev server's frame by default", () => {
  assert.equal(createServerFrameHost().src, "/__nora/frame");
  assert.equal(createServerFrameHost({ src: "/x" }).src, "/x");
});

test("show posts a select to the frame, at our own origin only", () => {
  stubWindow();
  const { frame, posted } = stubFrame();
  const connection = createServerFrameHost().connect(frame);

  connection.show("src/Card.jsx#Card", "dark");

  assert.deepEqual(posted, [
    {
      data: { source: CHANNEL, type: "select", id: "src/Card.jsx#Card", theme: "dark" },
      origin: ORIGIN,
    },
  ]);
});

test("nothing is posted before there is something to show", () => {
  const win = stubWindow();
  const { frame, posted, load } = stubFrame();
  createServerFrameHost().connect(frame);

  load();
  win.receive({ source: CHANNEL, type: "ready" });

  assert.equal(posted.length, 0);
});

test("the latest state is sent again when the frame is ready, and when it loads", () => {
  const win = stubWindow();
  const { frame, posted, load } = stubFrame();
  const connection = createServerFrameHost().connect(frame);

  connection.show("a", "light");
  connection.show("b", "dark");
  posted.length = 0;

  win.receive({ source: CHANNEL, type: "ready" });
  load();

  assert.equal(posted.length, 2);
  for (const { data } of posted) assert.deepEqual([data.id, data.theme], ["b", "dark"]);
});

test("a ready from another origin, or another channel, is ignored", () => {
  const win = stubWindow();
  const { frame, posted } = stubFrame();
  const connection = createServerFrameHost().connect(frame);
  connection.show("a", "light");
  posted.length = 0;

  win.receive({ source: CHANNEL, type: "ready" }, "https://elsewhere.example");
  win.receive({ source: "someone-else", type: "ready" });

  assert.equal(posted.length, 0);
});

test("disconnect removes every listener it added", () => {
  const win = stubWindow();
  const { frame, loadListeners } = stubFrame();
  const connection = createServerFrameHost().connect(frame);
  assert.equal(win.count("message"), 1);
  assert.equal(loadListeners(), 1);

  connection.disconnect();

  assert.equal(win.count("message"), 0);
  assert.equal(loadListeners(), 0);
});

test("a chord relayed by the frame reaches the shell", () => {
  const win = stubWindow();
  const chords = [];
  const stop = createServerFrameHost().onShortcut((c) => chords.push(c));

  win.receive({ source: CHANNEL, type: "shortcut", chord: "picker" });
  win.receive({ source: CHANNEL, type: "shortcut", chord: "next" }, "https://elsewhere.example");
  win.receive({ source: CHANNEL, type: "ready" });

  assert.deepEqual(chords, ["picker"]);

  stop();
  win.receive({ source: CHANNEL, type: "shortcut", chord: "dismiss" });
  assert.deepEqual(chords, ["picker"]);
  assert.equal(win.count("message"), 0);
});
