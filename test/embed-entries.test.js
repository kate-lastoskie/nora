import test from "node:test";
import assert from "node:assert/strict";
import { buildEntries, sameMap } from "../src/client/core/embed-entries.js";

/** `<Nora components={…}>` becomes the same entries the CLI's registry has. */

function Card() {
  return null;
}
function Toast() {
  return null;
}

test("each key becomes an entry named after it", () => {
  const entries = buildEntries({ Card, Toast });
  assert.deepEqual(
    entries.map((e) => [e.id, e.name, e.file, e.exportName, e.group, e.unsupported]),
    [
      ["Card", "Card", "Card", "default", "", null],
      ["Toast", "Toast", "Toast", "default", "", null],
    ],
  );
});

test("an entry loads the component it was given", async () => {
  const [entry] = buildEntries({ Card });
  const mod = await entry.load();
  assert.equal(mod[entry.exportName], Card);
});

test("memo, forwardRef and lazy objects count as components", () => {
  const wrapped = { $$typeof: Symbol.for("react.memo"), type: Card };
  assert.equal(buildEntries({ Wrapped: wrapped })[0].unsupported, null);
});

test("anything else is listed, but says why it cannot render", () => {
  const entries = buildEntries({ Nothing: undefined, Text: "Card", Empty: null, List: [] });
  for (const e of entries) assert.ok(e.unsupported, e.name);
  assert.match(entries[0].unsupported, /Nothing is not a React component \(got undefined\)/);
  assert.match(entries[2].unsupported, /got null/);
  assert.match(entries[3].unsupported, /got an array/);
});

test("no components is an empty list, not a crash", () => {
  assert.deepEqual(buildEntries({}), []);
  assert.deepEqual(buildEntries(undefined), []);
});

test("a rebuilt map with the same components is the same map", () => {
  assert.equal(sameMap({ Card, Toast }, { Card, Toast }), true);
  assert.equal(sameMap({ Card }, { Card, Toast }), false);
  assert.equal(sameMap({ Card, Toast }, { Toast, Card }), false, "order is the listing order");
  assert.equal(sameMap({ Card }, { Card: Toast }), false);
});
