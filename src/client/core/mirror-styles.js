/**
 * Keep a copy of one document's stylesheets inside another.
 *
 * The embed renders the previewed component into an iframe on the host app's
 * page, and that iframe starts with no CSS at all. The component's styles are
 * the host app's styles, so they are copied in — and kept copied, because a dev
 * server adds and rewrites `<style>` tags long after the page has loaded (Vite
 * and Next both inject CSS as modules load, and swap it on every edit).
 *
 * What is copied: every `<style>` and every `<link rel="stylesheet">`, in
 * document order, except nora's own (anything marked `data-nora-styles`).
 * Copies go in front of `before`, so whatever the frame adds after it — nora's
 * frame.css — still comes last and wins ties, as it does in the CLI's frame.
 *
 * One gap, stated rather than hidden: CSS-in-JS libraries in production mode
 * (emotion, styled-components) write rules with `insertRule`, which changes no
 * DOM and fires no mutation. Rules present when a tag is copied are carried
 * over; rules inserted after that are not. In development those libraries
 * write text nodes instead, which are followed.
 */

/** Marks a stylesheet as nora's own, so it is never copied into a preview. */
export const OWN_STYLES_ATTR = "data-nora-styles";

const SELECTOR = 'style, link[rel~="stylesheet" i]';

/**
 * @param {any} node
 * @returns {boolean}
 */
export function isMirrorable(node) {
  if (!node || node.nodeType !== 1) return false;
  if (node.hasAttribute?.(OWN_STYLES_ATTR)) return false;
  const tag = String(node.tagName).toUpperCase();
  if (tag === "STYLE") return true;
  if (tag !== "LINK") return false;
  const rel = String(node.getAttribute?.("rel") ?? "").toLowerCase();
  return rel.split(/\s+/).includes("stylesheet");
}

/**
 * The text a copy of this `<style>` should hold. Usually its own text; for a
 * tag a CSS-in-JS library filled through the CSSOM, the rules it holds now.
 *
 * @param {any} style
 * @returns {string}
 */
export function styleText(style) {
  const text = style.textContent ?? "";
  if (text.trim()) return text;
  try {
    const rules = style.sheet?.cssRules;
    if (rules?.length) return Array.from(rules, (r) => r.cssText).join("\n");
  } catch {
    /* a sheet we may not read; its text, empty, is all there is */
  }
  return text;
}

/**
 * Copy `from`'s stylesheets into `to`, in front of `before`, and keep them in
 * step until stopped.
 *
 * @param {Document} from
 * @param {Document} to
 * @param {Node} before A node already in `to`'s head that copies go in front of.
 * @returns {{ sync: () => void, stop: () => void }}
 */
export function mirrorStyles(from, to, before) {
  /** @type {Map<Element, { copy: Element, text: string | null, href: string | null }>} */
  const copies = new Map();

  const sync = () => {
    const live = Array.from(from.querySelectorAll(SELECTOR)).filter(isMirrorable);
    const keep = new Set(live);

    for (const [original, { copy }] of copies) {
      if (keep.has(original)) continue;
      copy.remove();
      copies.delete(original);
    }

    for (const original of live) {
      const isStyle = String(original.tagName).toUpperCase() === "STYLE";
      const text = isStyle ? styleText(original) : null;
      // Absolute, so the copy resolves against the page and not about:blank.
      const href = isStyle ? null : absolute(original.getAttribute("href"), from.baseURI);
      const known = copies.get(original);
      if (known && known.text === text && known.href === href) continue;

      const copy = /** @type {Element} */ (to.importNode(original, !isStyle));
      if (isStyle) copy.textContent = text;
      else if (href) copy.setAttribute("href", href);
      // Replaced in place, so the cascade never briefly loses it.
      if (known) known.copy.replaceWith(copy);
      copies.set(original, { copy, text, href });
    }

    // Put the copies in the page's order, ending right before `before`. Only
    // a copy out of place is moved: moving a <link> makes the browser apply it
    // afresh, which shows as a flash.
    let next = before;
    for (let i = live.length - 1; i >= 0; i--) {
      const { copy } = copies.get(live[i]);
      if (copy.nextSibling !== next) before.parentNode.insertBefore(copy, next);
      next = copy;
    }
  };

  sync();

  // Not every environment has one (Node, for the tests), and without one the
  // copy is simply a snapshot.
  const Observer = globalThis.MutationObserver;
  let observer = null;
  if (Observer) {
    observer = new Observer((records) => {
      if (records.some((r) => touchesStyles(r))) sync();
    });
    // Styles live in the head, so watch all of it, text included — that is
    // how an edited stylesheet arrives. The body is watched only for tags
    // added straight to it: watching its subtree would mean waking on every
    // render the host app does.
    observer.observe(from.head, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["href", "rel", "media", "disabled"],
    });
    if (from.body) observer.observe(from.body, { childList: true });
  }

  return {
    sync,
    stop() {
      observer?.disconnect();
      for (const { copy } of copies.values()) copy.remove();
      copies.clear();
    },
  };
}

/**
 * @param {string | null} href
 * @param {string} base
 * @returns {string | null}
 */
function absolute(href, base) {
  if (!href) return null;
  try {
    return new URL(href, base).href;
  } catch {
    return href;
  }
}

/** @param {MutationRecord} record */
function touchesStyles(record) {
  if (record.type === "childList") {
    const nodes = [...record.addedNodes, ...record.removedNodes];
    if (nodes.some(isMirrorable)) return true;
  }
  // Text inside a <style>, or an attribute on one.
  let node = /** @type {any} */ (record.target);
  if (node?.nodeType === 3) node = node.parentNode;
  return isMirrorable(node);
}
