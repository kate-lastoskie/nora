/**
 * The embed's registry: what `<Nora components={…}>` becomes, in the shape the
 * shell already lists. Kept out of embed.jsx so it can be tested in Node,
 * without a bundler or a renderer.
 */

/**
 * Turn the `components` map into the entries the shell lists.
 *
 * The key is the name: it is what the picker shows, what search matches, and
 * what goes in the URL. There is no file and no folder behind any of them.
 *
 * @param {Record<string, unknown>} components
 * @returns {import("virtual:nora/registry").NoraEntry[]}
 */
export function buildEntries(components) {
  return Object.entries(components ?? {}).map(([name, Component]) => ({
    id: name,
    name,
    file: name,
    exportName: "default",
    group: "",
    unsupported: isComponent(Component)
      ? null
      : `${name} is not a React component (got ${describe(Component)}).`,
    load: async () => ({ default: Component }),
  }));
}

/**
 * A function, or one of React's wrapped component objects (memo, forwardRef,
 * lazy), which carry `$$typeof`.
 *
 * @param {unknown} value
 */
function isComponent(value) {
  if (typeof value === "function") return true;
  return typeof value === "object" && value !== null && "$$typeof" in value;
}

/** @param {unknown} value */
function describe(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  return typeof value === "object" ? "an object" : typeof value;
}

/**
 * @param {Record<string, unknown>} a
 * @param {Record<string, unknown>} b
 */
export function sameMap(a, b) {
  const ak = Object.keys(a ?? {});
  const bk = Object.keys(b ?? {});
  return ak.length === bk.length && ak.every((k, i) => k === bk[i] && a[k] === b[k]);
}
