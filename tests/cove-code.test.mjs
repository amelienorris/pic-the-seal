import { test } from "node:test";
import assert from "node:assert/strict";
import { checkName, cleanState, makeCoveCode, readCoveCode, CODE_PREFIX } from "../js/cove-code.js";

const hut = { name: "Test Hut", lot: "dune_west", parts: [{ shape: "box", size: [3, 2, 3], at: [0, 0, 0], ink: "cream" }] };
const cove = {
  version: 1,
  name: "Biscuit",
  mood: { hunger: 3, curiosity: 8, energy: 5, contentment: 9 },
  likes: { lighthouse: 1.2, kelp_forest: 0.4 },
  place: "pier",
  journal: [{ id: "j-abc", at: "2026-12-01T10:00:00.000Z", place: "lighthouse", text: "I counted eleven starfish today.", souvenir: "shell", by: "pic" }],
  offerings: [{ at: "2026-12-01T09:00:00.000Z", kind: "herring", note: "my name is Sam and I live on Elm St", by: "visitor" }],
  buildings: [{ id: "b-xyz", at: "2026-12-01T11:00:00.000Z", design: hut, by: "pic" }],
  trips: [],
  trip: { island: "gull_market", started: 1 },
};

test("names: letters, spaces, apostrophes and hyphens only", () => {
  assert.deepEqual(checkName("  Sir  Biscuit "), { ok: true, name: "Sir Biscuit" });
  assert.deepEqual(checkName("Zoë-Mae O'Seal"), { ok: true, name: "Zoë-Mae O'Seal" });
  assert.deepEqual(checkName(""), { ok: true, name: null });
  for (const bad of ["sam@mail.com", "555 1234", "http://x", "<b>hi</b>", "-dash", "a".repeat(21)]) assert.equal(checkName(bad).ok, false, bad);
});

test("a cove code round-trips, without fish notes or an open trip", async () => {
  const code = await makeCoveCode(cove);
  assert.ok(code.startsWith(CODE_PREFIX));
  assert.match(code, /^PIC1\.[A-Za-z0-9_-]+$/);
  const back = await readCoveCode(`  ${code.slice(0, 20)}\n${code.slice(20)}  `);
  assert.equal(back.ok, true);
  assert.equal(back.state.name, "Biscuit");
  assert.equal(back.state.place, "pier");
  assert.equal(back.state.journal[0].text, cove.journal[0].text);
  assert.equal(back.state.buildings[0].design.name, "Test Hut");
  assert.equal(back.state.offerings[0].note, "");
  assert.equal(back.state.trip, null);
  assert.equal(JSON.stringify(back).includes("Elm"), false);
});

test("bad codes are refused with a reason", async () => {
  assert.match((await readCoveCode("")).reason, /Paste/);
  assert.match((await readCoveCode("hello")).reason, /starts with/);
  assert.match((await readCoveCode("PIC1.!!!!")).reason, /damaged/);
  assert.match((await readCoveCode("PIC1." + "A".repeat(300_000))).reason, /too long/);
});

test("untrusted fields are dropped, clamped or skipped", () => {
  const r = cleanState({
    name: "evil@x.com",
    mood: { hunger: 99, energy: "x" },
    likes: { "<script>": 5, beach: 1e9 },
    place: "moon",
    journal: [{ at: "nope", place: "beach", text: "long enough text" }, { at: "2026-12-01T00:00:00Z", place: "beach", text: "x".repeat(5000), by: "admin", id: "../../" }],
    buildings: [{ design: hut }, { design: hut }, { design: { ...hut, lot: "moon" } }],
    trips: [{ at: "2026-12-01T00:00:00Z", island: "atlantis" }],
    offerings: [{ at: "2026-12-01T00:00:00Z", kind: "bomb" }],
    __proto__evil: 1,
  });
  assert.equal(r.ok, true);
  const s = r.state;
  assert.equal(s.name, null);
  assert.equal(s.mood.hunger, 10);
  assert.equal(s.mood.energy, 7);
  assert.deepEqual(s.likes, { beach: 50 });
  assert.equal(s.place, "beach");
  assert.equal(s.journal.length, 1);
  assert.equal(s.journal[0].text.length, 600);
  assert.equal(s.journal[0].by, "pic");
  assert.match(s.journal[0].id, /^j-/);
  assert.equal(s.buildings.length, 1);
  assert.equal(s.trips.length, 0);
  assert.equal(s.offerings.length, 0);
  assert.equal(r.skipped, 5);
  assert.equal("__proto__evil" in s, false);
  assert.equal(cleanState(null).ok, false);
  assert.equal(cleanState([1]).ok, false);
});

test("a decompression bomb is refused", async () => {
  const big = new TextEncoder().encode(JSON.stringify({ name: "Pic", pad: "a".repeat(5_000_000) }));
  const out = new Uint8Array(await new Response(new Blob([big]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
  let s = "";
  for (const b of out) s += String.fromCharCode(b);
  const code = "PIC1." + btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  assert.match((await readCoveCode(code)).reason, /too big/);
});

test("interests, stamps, drawings, sales and explored sites travel in a code", async () => {
  const T = "2026-12-02T10:00:00.000Z";
  const code = await makeCoveCode({
    ...cove,
    interests: [{ topic: "Trains", spark: { kind: "visitor", text: "my name is Sam" }, started_at: T, points: 7, status: "active", notes: [{ at: T, text: "Trains go choo." }] }],
    stamps: [{ name: "little train", at: T, marks: [{ kind: "rect", at: [10, 40], size: [80, 30], ink: "navy", fill: true }] }],
    drawings: [
      { id: "d-abc123", at: T, title: "Choo", marks: [{ kind: "stamp", stamp: "little train", at: [50, 50], scale: 1 }] },
      { id: "d-bad", at: T, title: "Uses a missing stamp", marks: [{ kind: "stamp", stamp: "nope", at: [50, 50] }] },
    ],
    sold: ["d-abc123", "d-ghost"],
    explored: [{ name: "Good", url: "https://example.org/", at: T, ok: true }, { name: "Bad", url: "javascript:alert(1)" }],
  });
  const { ok, state, skipped } = await readCoveCode(code);
  assert.equal(ok, true);
  assert.equal(state.interests[0].topic.toLowerCase(), "trains");
  assert.equal(JSON.stringify(state.interests).includes("Sam"), false);
  assert.equal(state.stamps[0].name, "little train");
  assert.deepEqual(state.drawings.map((d) => d.id), ["d-abc123"]);
  assert.deepEqual(state.sold, ["d-abc123"]);
  assert.deepEqual(state.explored.map((e) => e.url), ["https://example.org/"]);
  assert.equal(skipped, 0, "the code was cleaned when it was made");
});

test("the visitor's name replaces the word Pic, and only that word", async () => {
  globalThis.MutationObserver ??= class {};
  const { withName } = await import("../js/naming.js");
  assert.equal(withName("Talk to Pic", "Kek"), "Talk to Kek");
  assert.equal(withName("Pic's journal · How Pic thinks", "Kek"), "Kek's journal · How Kek thinks");
  assert.equal(withName("Picture this, pic_the_seal", "Kek"), "Picture this, pic_the_seal");
  assert.equal(withName("Talk to Pic", "Pic"), "Talk to Pic");
  assert.equal(withName("Talk to Pic", "$& $1"), "Talk to $& $1");
});
