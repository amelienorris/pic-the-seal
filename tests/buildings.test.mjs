import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDesign, LOTS, LIMITS, PIECES, SHAPES, INKS } from "../js/world/buildings.js";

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

test("pieces pass, keep their ink2, and work when named as a shape too", () => {
  const r = checkDesign({ ...hut, parts: [
    { piece: "seal", size: [2, 2, 2.4], at: [0, 0, 0], ink: "blue", ink2: "cream" },
    { shape: "tower", size: [2, 5, 2], at: [2, 0, 0], ink: "white" },
  ] });
  assert.equal(r.ok, true);
  assert.equal(r.design.parts[0].piece, "seal");
  assert.equal(r.design.parts[0].ink2, "cream");
  assert.equal(r.design.parts[1].piece, "tower");
  assert.equal(r.design.parts[1].shape, undefined);
});

test("a piece with no size gets its good size", () => {
  const r = checkDesign({ ...hut, parts: [{ piece: "lantern", at: [0, 0, 0], ink: "navy" }] });
  assert.deepEqual(r.design.parts[0].size, PIECES.lantern.size);
});

test("unknown pieces and inherited names are refused", () => {
  for (const bad of ["dragon", "__proto__", "constructor", "toString"]) {
    assert.equal(checkDesign({ ...hut, parts: [{ piece: bad, size: [1, 1, 1], at: [0, 0, 0], ink: "teal" }] }).ok, false, bad);
    assert.equal(checkDesign({ ...hut, parts: [{ shape: bad, size: [1, 1, 1], at: [0, 0, 0], ink: "teal" }] }).ok, false, bad);
    assert.equal(checkDesign({ ...hut, parts: [{ shape: "box", size: [1, 1, 1], at: [0, 0, 0], ink: bad }] }).ok, false, bad);
  }
  assert.match(checkDesign({ ...hut, parts: [{ piece: "door", size: [1, 1, 1], at: [0, 0, 0], ink: "teal", ink2: "gold" }] }).reason, /ink2/);
});

test("tilt is clamped, mirror needs an offset, and junk fields are dropped", () => {
  const r = checkDesign({ ...hut, parts: [
    { shape: "cylinder", size: [0.1, 1, 0.1], at: [1, 2, 0], tilt: [500, "x"], mirror: true, ink: "brown", onload: "alert(1)" },
    { shape: "box", size: [1, 1, 1], at: [0, 0, 0], mirror: true, tilt: [0, 0], ink: "teal" },
  ] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.design.parts[0].tilt, [LIMITS.tilt, 0]);
  assert.equal(r.design.parts[0].mirror, true);
  assert.equal(r.design.parts[0].onload, undefined);
  assert.equal(r.design.parts[1].mirror, undefined);
  assert.equal(r.design.parts[1].tilt, undefined);
});

test("a design can't draw more than the shape limit", () => {
  const parts = Array.from({ length: LIMITS.parts }, (_, i) => ({ piece: "lantern", size: [1, 1, 1], at: [1, i * 0.3, 0], mirror: true, ink: "navy" }));
  assert.match(checkDesign({ ...hut, parts }).reason, /shapes/);
});

test("old designs still pass unchanged", () => {
  const r = checkDesign(hut);
  assert.deepEqual(r.design.parts[0], { shape: "box", size: [3, 2, 3], at: [0, 0, 0], turn: 0, ink: "cream" });
});

test("every piece recipe uses known shapes and inks and fits its unit box", () => {
  for (const [id, piece] of Object.entries(PIECES)) {
    assert.ok(piece.about && piece.size.length === 3, id);
    for (const p of piece.parts) {
      assert.ok(SHAPES.includes(p.shape), `${id}: ${p.shape}`);
      assert.ok(p.ink === "main" || p.ink === "accent" || INKS[p.ink], `${id}: ${p.ink}`);
      assert.ok(Math.abs(p.at[0]) <= 0.6 && Math.abs(p.at[2]) <= 0.6 && p.at[1] >= 0 && p.at[1] <= 1, `${id} at ${p.at}`);
    }
  }
});

test("the architect guide names every piece", async () => {
  const { readFile } = await import("node:fs/promises");
  const hocon = await readFile(new URL("../pic_the_seal.hocon", import.meta.url), "utf8");
  for (const piece of Object.keys(PIECES)) assert.match(hocon, new RegExp(`\\b${piece}\\b`), piece);
});

test("pieces and mirrors build into meshes", async () => {
  const { buildDesign } = await import("../js/world/buildings.js");
  const r = checkDesign({ ...hut, parts: [
    { piece: "seal", size: [2, 2, 2.4], at: [0, 0, 0], ink: "blue" },
    { shape: "capsule", size: [0.3, 1, 0.3], at: [1, 0, 0], tilt: [0, -30], mirror: true, ink: "teal" },
    { shape: "taper", size: [1, 2, 1], at: [-2, 0, 0], ink: "white" },
    { shape: "pyramid", size: [1, 1, 1], at: [2, 0, 2], ink: "pink" },
  ] });
  const g = buildDesign(r.design);
  assert.equal(g.userData.parts.length, 5);
  assert.equal(g.userData.parts[0].children.length, PIECES.seal.parts.length);
  assert.equal(g.userData.parts[2].position.x, -1);
});
