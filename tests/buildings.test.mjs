import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDesign, LOTS, LIMITS } from "../js/world/buildings.js";

const hut = {
  name: "Test Hut",
  lot: "dune_west",
  parts: [
    { shape: "box", size: [3, 2, 3], at: [0, 0, 0], ink: "cream" },
    { shape: "wedge", size: [3.4, 1.2, 3.4], at: [0, 2, 0], ink: "pink" },
  ],
};

test("a valid design passes and keeps its parts", () => {
  const r = checkDesign(hut);
  assert.equal(r.ok, true);
  assert.equal(r.design.parts.length, 2);
  assert.deepEqual(r.design.parts[1].at, [0, 2, 0]);
});

test("unknown shapes, inks and lots are refused with a reason", () => {
  assert.match(checkDesign({ ...hut, lot: "moon" }).reason, /Unknown lot/);
  assert.match(checkDesign({ ...hut, parts: [{ ...hut.parts[0], shape: "teapot" }] }).reason, /unknown shape/);
  assert.match(checkDesign({ ...hut, parts: [{ ...hut.parts[0], ink: "gold" }] }).reason, /unknown ink/);
  assert.match(checkDesign({ ...hut, name: "  " }).reason, /name/);
  assert.match(checkDesign({ ...hut, parts: [] }).reason, /at least one part/);
});

test("too many parts are refused", () => {
  const parts = Array.from({ length: LIMITS.parts + 1 }, () => hut.parts[0]);
  assert.equal(checkDesign({ ...hut, parts }).ok, false);
});

test("sizes and positions are clamped to the lot", () => {
  const r = checkDesign({ ...hut, parts: [{ shape: "box", size: [99, -3, "x"], at: [50, -5, -50], ink: "teal" }] });
  assert.equal(r.ok, true);
  const p = r.design.parts[0];
  assert.deepEqual(p.size, [LIMITS.size, 0.1, 1]);
  assert.deepEqual(p.at, [LIMITS.offset, 0, -LIMITS.offset]);
});

test("every lot has a name and coordinates", () => {
  for (const [id, lot] of Object.entries(LOTS)) {
    assert.ok(lot.name, id);
    assert.ok(Number.isFinite(lot.x) && Number.isFinite(lot.z), id);
  }
});
