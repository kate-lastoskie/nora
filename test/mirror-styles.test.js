import test from "node:test";
import assert from "node:assert/strict";
import {
  OWN_STYLES_ATTR,
  isMirrorable,
  mirrorStyles,
  styleText,
} from "../src/client/core/mirror-styles.js";

/**
 * The embed copies the host page's stylesheets into its preview frame. Node has
 * no DOM, so this is a fake one: just enough of Element and Document for what
 * mirror-styles.js touches, and nothing it could pass by accident. There is no
 * MutationObserver here either, so each test calls sync() where the browser
 * would have woken it.
 */

class FakeElement {
  constructor(tagName, attrs = {}, text = "") {
    this.nodeType = 1;
    this.tagName = tagName.toUpperCase();
    this.attrs = { ...attrs };
    this.textContent = text;
    this.parentNode = null;
    this.sheet = null;
  }
  getAttribute(name) {
    return name in this.attrs ? this.attrs[name] : null;
  }
  hasAttribute(name) {
    return name in this.attrs;
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  get nextSibling() {
    const list = this.parentNode?.children;
    return list ? (list[list.indexOf(this) + 1] ?? null) : null;
  }
  remove() {
    const list = this.parentNode?.children;
    if (list) list.splice(list.indexOf(this), 1);
    this.parentNode = null;
  }
  replaceWith(other) {
    const list = this.parentNode.children;
    other.remove();
    list.splice(list.indexOf(this), 1, other);
    other.parentNode = this.parentNode;
    this.parentNode = null;
  }
}

class FakeParent {
  constructor() {
    this.children = [];
  }
  insertBefore(node, ref) {
    node.remove();
    const at = ref ? this.children.indexOf(ref) : this.children.length;
    this.children.splice(at, 0, node);
    node.parentNode = this;
  }
  append(node) {
    this.insertBefore(node, null);
  }
}

/** The host page: a head whose style and link tags are queried in order. */
function hostPage(...nodes) {
  const head = new FakeParent();
  nodes.forEach((n) => head.append(n));
  return {
    head,
    baseURI: "http://app.test/dashboard/",
    querySelectorAll: () => head.children.filter((n) => /^(STYLE|LINK)$/.test(n.tagName)),
  };
}

/** The frame: a head holding only nora's own stylesheet, which copies go before. */
function framePage() {
  const head = new FakeParent();
  const own = new FakeElement("style", {}, ".noraf-stage{}");
  head.append(own);
  let made = 0;
  return {
    head,
    own,
    made: () => made,
    importNode(node, deep) {
      made++;
      const copy = new FakeElement(node.tagName, node.attrs, deep ? node.textContent : "");
      return copy;
    },
    /** What the frame's head holds, as short labels, in order. */
    contents: () =>
      head.children.map((n) =>
        n === own
          ? "OWN"
          : n.tagName === "LINK"
            ? `link:${n.attrs.href}`
            : `style:${n.textContent}`,
      ),
  };
}

const style = (text, attrs) => new FakeElement("style", attrs, text);
const link = (href, rel = "stylesheet") => new FakeElement("link", { rel, href });

test("which tags count as stylesheets", () => {
  assert.equal(isMirrorable(style("a{}")), true);
  assert.equal(isMirrorable(link("/a.css")), true);
  assert.equal(isMirrorable(link("/a.css", "Preload Stylesheet")), true);
  assert.equal(isMirrorable(link("/icon.png", "icon")), false);
  assert.equal(isMirrorable(style("a{}", { [OWN_STYLES_ATTR]: "shell" })), false);
  assert.equal(isMirrorable(new FakeElement("script")), false);
  assert.equal(isMirrorable({ nodeType: 3, textContent: "a{}" }), false);
  assert.equal(isMirrorable(null), false);
});

test("copies the page's stylesheets in order, before nora's own", () => {
  const host = hostPage(
    style("body{color:red}"),
    link("/app.css"),
    link("/favicon.ico", "icon"),
    style(".nora-bar{}", { [OWN_STYLES_ATTR]: "shell" }),
    style(".card{}"),
  );
  const frame = framePage();

  mirrorStyles(/** @type {any} */ (host), /** @type {any} */ (frame), frame.own);

  assert.deepEqual(frame.contents(), [
    "style:body{color:red}",
    "link:http://app.test/app.css",
    "style:.card{}",
    "OWN",
  ]);
});

test("a relative link is made absolute against the page, not about:blank", () => {
  const host = hostPage(link("styles/app.css"));
  const frame = framePage();
  mirrorStyles(/** @type {any} */ (host), /** @type {any} */ (frame), frame.own);
  assert.deepEqual(frame.contents(), ["link:http://app.test/dashboard/styles/app.css", "OWN"]);
});

test("a stylesheet added later is picked up, in its place", () => {
  const first = style("a{}");
  const last = style("c{}");
  const host = hostPage(first, last);
  const frame = framePage();
  const mirror = mirrorStyles(/** @type {any} */ (host), /** @type {any} */ (frame), frame.own);
  const [firstCopy, lastCopy] = frame.head.children;

  host.head.insertBefore(style("b{}"), last);
  mirror.sync();

  assert.deepEqual(frame.contents(), ["style:a{}", "style:b{}", "style:c{}", "OWN"]);
  // The two already there are the same nodes, not fresh copies.
  assert.equal(frame.head.children[0], firstCopy);
  assert.equal(frame.head.children[2], lastCopy);
});

test("an edited stylesheet is replaced in place; the others are left alone", () => {
  const edited = style(".card{color:red}");
  const host = hostPage(style("a{}"), edited, link("/app.css"));
  const frame = framePage();
  const mirror = mirrorStyles(/** @type {any} */ (host), /** @type {any} */ (frame), frame.own);
  const [aCopy, , linkCopy] = frame.head.children;
  const before = frame.made();

  edited.textContent = ".card{color:blue}";
  mirror.sync();

  assert.deepEqual(frame.contents(), [
    "style:a{}",
    "style:.card{color:blue}",
    "link:http://app.test/app.css",
    "OWN",
  ]);
  assert.equal(frame.made() - before, 1, "only the edited tag is copied again");
  assert.equal(frame.head.children[0], aCopy);
  assert.equal(frame.head.children[2], linkCopy);
});

test("a stylesheet removed from the page is removed from the frame", () => {
  const gone = link("/old.css");
  const host = hostPage(style("a{}"), gone);
  const frame = framePage();
  const mirror = mirrorStyles(/** @type {any} */ (host), /** @type {any} */ (frame), frame.own);

  gone.remove();
  mirror.sync();

  assert.deepEqual(frame.contents(), ["style:a{}", "OWN"]);
});

test("a link whose href changes is copied again", () => {
  const swapped = link("/app.css?v=1");
  const host = hostPage(swapped);
  const frame = framePage();
  const mirror = mirrorStyles(/** @type {any} */ (host), /** @type {any} */ (frame), frame.own);

  swapped.setAttribute("href", "/app.css?v=2");
  mirror.sync();

  assert.deepEqual(frame.contents(), ["link:http://app.test/app.css?v=2", "OWN"]);
});

test("a style filled through the CSSOM is copied with the rules it holds", () => {
  const cssInJs = style("");
  cssInJs.sheet = {
    cssRules: [{ cssText: ".a { color: red; }" }, { cssText: ".b { margin: 0px; }" }],
  };
  assert.equal(styleText(cssInJs), ".a { color: red; }\n.b { margin: 0px; }");

  const unreadable = style("");
  Object.defineProperty(unreadable, "sheet", {
    get: () => ({
      get cssRules() {
        throw new Error("SecurityError");
      },
    }),
  });
  assert.equal(styleText(unreadable), "");
});

test("stop takes every copy back out and leaves nora's own", () => {
  const host = hostPage(style("a{}"), link("/app.css"));
  const frame = framePage();
  const mirror = mirrorStyles(/** @type {any} */ (host), /** @type {any} */ (frame), frame.own);

  mirror.stop();

  assert.deepEqual(frame.contents(), ["OWN"]);
});
