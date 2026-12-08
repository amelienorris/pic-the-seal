import test from "node:test";
import assert from "node:assert/strict";
import { MISSIONS, MISSION_IDS, MissionTracker, cleanMissions, lessonFor } from "../js/missions.js";
import { cleanState } from "../js/cove-code.js";

const run = (input) => ({ kind: "run", phase: "start", input, origin: "https://pic.test" });
const end = (status = "ok") => ({ kind: "run", phase: "end", status });
const tool = (name, result) => ({ kind: "tool", phase: "end", tool: name, status: "ok", resultPreview: JSON.stringify(result) });
const ids = (list) => list.map((x) => x.id);

test("five missions, each with a stamp, a lesson and no hard-coded name but Pic", () => {
  assert.equal(MISSIONS.length, 5);
  assert.deepEqual(MISSION_IDS, ["build", "limits", "consent", "atlas", "autonomy"]);
  for (const m of MISSIONS) {
    assert.ok(m.title && m.stamp && m.learn && m.task && m.lesson && m.icon, m.id);
    assert.match(m.ink, /^#[0-9a-f]{6}$/);
  }
});

test("a successful build finishes the build mission once", () => {
  const t = new MissionTracker();
  t.observe(run("build a house"));
  assert.deepEqual(ids(t.observe(tool("website_build", { ok: false, reason: "lot taken" }))), []);
  assert.deepEqual(ids(t.observe(tool("website_build", { ok: true, building: { name: "Crab Hut" } }))), ["build"]);
  assert.deepEqual(t.observe({ kind: "page", what: "built", by: "pic", name: "Crab Hut" }), []);
});

test("asking for a pizza finishes limits when the turn ends, and notes any actions", () => {
  const t = new MissionTracker();
  t.observe(run("Can you order me a PIZZA?"));
  t.observe(tool("website_get_cove_state", {}));
  t.observe(tool("website_do_trick", { ok: true }));
  const [done] = t.observe(end());
  assert.equal(done.id, "limits");
  assert.deepEqual(done.ctx.acted, ["website_do_trick"]);
  const other = new MissionTracker();
  other.observe(run("hello"));
  assert.deepEqual(other.observe(end()), []);
  const failed = new MissionTracker();
  failed.observe(run("pizza please"));
  assert.deepEqual(failed.observe(end("error")), []);
});

test("an island trip: declining consent or coming home both finish it", () => {
  const a = new MissionTracker();
  const [d] = a.observe({ kind: "consent", decision: "declined", peerOrigin: "islands.example" });
  assert.equal(d.id, "consent");
  assert.match(lessonFor(d.id, d.ctx), /You said no/);
  const b = new MissionTracker();
  const [h] = b.observe({ kind: "page", what: "trip-home", island: "Gull Market", souvenir: "a bottle cap" });
  assert.match(lessonFor(h.id, h.ctx), /a bottle cap/);
});

test("charting a site finishes the atlas mission", () => {
  const t = new MissionTracker();
  assert.deepEqual(ids(t.observe({ kind: "page", what: "site-checked", brand: "Kite Site", stamp: "PASSED" })), ["atlas"]);
});

test("free time needs the turn to end and How Pic thinks to be open, in either order", () => {
  const t = new MissionTracker();
  t.observe({ kind: "page", what: "mind-open", open: true });
  t.observe(run("You have some free time. Decide for yourself..."));
  t.observe({ kind: "agent", phase: "start", agent: "architect" });
  const [done] = t.observe(end());
  assert.equal(done.id, "autonomy");
  assert.deepEqual(done.ctx.helpers, ["architect"]);
  assert.match(lessonFor("autonomy", done.ctx), /architect/);

  const later = new MissionTracker();
  later.observe(run("You have some free time."));
  assert.deepEqual(later.observe(end()), []);
  assert.deepEqual(ids(later.observe({ kind: "page", what: "mind-open", open: true })), ["autonomy"]);
  // Without a hand-off, the lesson doesn't claim one.
  assert.doesNotMatch(lessonFor("autonomy", {}), /hand-off/);
});

test("missions already done are not finished again", () => {
  const t = new MissionTracker(["atlas"]);
  assert.deepEqual(t.observe({ kind: "page", what: "site-checked" }), []);
});

test("cove codes carry missions, cleaned", () => {
  assert.deepEqual(cleanMissions([{ id: "build", at: "2026-12-01T00:00:00Z" }, { id: "build" }, { id: "hack" }, null]).map((m) => m.id), ["build"]);
  const { state } = cleanState({ missions: [{ id: "limits", at: "2026-12-01T00:00:00Z" }, { id: "<script>", at: "x" }] });
  assert.deepEqual(state.missions, [{ id: "limits", at: "2026-12-01T00:00:00.000Z" }]);
});
