// The first minute: plain-words status while Pic works, the trail under each reply,
// the one-line mood on the top card, and the welcome card's starters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { friendlyStatus, TrailRecorder, trailSummary } from "../js/trail.js";
import { moodWords } from "../js/hud.js";
import { STARTERS } from "../js/welcome.js";
import { ISLANDS } from "../js/world/islands.js";

const islandNames = Object.values(ISLANDS).map((i) => i.name);
const islandTools = new Map(Object.values(ISLANDS).map((i) => [i.tool, { name: i.name, id: i.id }]));

test("the chat's status line reads as plain words, with the island named once", () => {
  const say = (t, name) => friendlyStatus(t, name, islandNames);
  assert.equal(say("Contacting Islands Gull Market Gull Market…"), "Visiting Gull Market…");
  assert.equal(say("Islands Gull Market Gull Market finished; reviewing the result…"), "Gull Market answered…");
  assert.equal(say("Running Website Set Sail…"), "Setting sail…");
  assert.equal(say("Running Website Something New…"), "Working…");
  assert.equal(say("Asking Navigator…"), "Handing this to the navigator…");
  assert.equal(say("Navigator is working…"), "The navigator is on it…");
  assert.equal(say("Gus is working…"), "Gus is answering…");
  assert.equal(say("Planning your request…", "Bubbles"), "Bubbles is thinking…");
  assert.equal(say("Bubbles is working…", "Bubbles"), "Bubbles is thinking…");
  assert.equal(say("Pic finished; bringing the answer together…"), "Pic is writing the answer…");
  // Already friendly, or unknown: left alone, so rewriting never loops.
  for (const t of ["Visiting Gull Market…", "Pic is thinking…", "Applying your latest guidance…"]) assert.equal(say(t), t);
});

test("the trail lists what Pic did, which teammate helped, and what was refused", () => {
  const island = Object.values(ISLANDS).find((i) => i.id === "gull_market");
  const rec = new TrailRecorder(islandTools);
  const o = "http://localhost:8080";
  const events = [
    { kind: "run", phase: "start", input: "visit", origin: o },
    { kind: "model_call", phase: "start", id: "m1", origin: o },
    { kind: "tool", phase: "start", id: "t1", tool: "website_get_cove_state", args: {}, origin: o },
    { kind: "tool", phase: "end", id: "t1", status: "ok", resultPreview: "{}" },
    { kind: "tool", phase: "start", id: "t2", tool: "navigator", args: { request: "Go to the market" }, origin: o },
    { kind: "agent", phase: "start", id: "a1", agent: "navigator", origin: o },
    { kind: "tool", phase: "start", id: "t3", parent: "a1", tool: "website_get_cove_state", args: {}, origin: o },
    { kind: "tool", phase: "start", id: "t4", parent: "a1", tool: "website_set_sail", args: { island: "gull_market" }, origin: o },
    { kind: "tool", phase: "end", id: "t4", status: "ok", resultPreview: JSON.stringify({ result: { ok: true } }) },
    { kind: "tool", phase: "start", id: "t5", parent: "a1", tool: island.tool, args: { request: "Hi Gus" }, origin: o },
    { kind: "consent", peerOrigin: "islands.example", decision: "declined" },
    { kind: "tool", phase: "end", id: "t5", status: "ok", resultPreview: "The user declined to contact islands.example. Proceed without it." },
    // The island's own agent runs on another origin: not part of Pic's trail.
    { kind: "tool", phase: "start", id: "x1", tool: "website_anything", args: {}, origin: "https://islands.example" },
    { kind: "run", phase: "end", status: "ok", durationMs: 1200 },
  ];
  let done = null;
  for (const ev of events) done = rec.onEvent(ev) || done;
  assert.ok(done);
  assert.equal(done.lines.filter((l) => l.kind === "look").length, 1, "looking around is said once");
  assert.ok(done.lines.some((l) => l.kind === "team" && /navigator/.test(l.text)));
  assert.ok(done.lines.some((l) => /^Navigator: Set sail for Gull Market/.test(l.text)));
  const visit = done.lines.find((l) => l.kind === "site");
  assert.equal(visit.ok, false);
  assert.equal(visit.declined, true);
  assert.match(visit.note, /You said no/);
  assert.equal(done.lines.filter((l) => l.kind === "consent").length, 0, "the no is shown once, on the visit");
  assert.ok(!done.lines.some((l) => l.text.includes("anything")));
  assert.deepEqual([...done.agents].sort(), ["navigator", "pic"]);
  assert.match(trailSummary(done), /^How Pic got there · 4 steps · 2 agents · you said no to one$/);
});

test("a refused tool shows as refused in the summary", () => {
  const rec = new TrailRecorder();
  rec.onEvent({ kind: "run", phase: "start", input: "build", origin: "o" });
  rec.onEvent({ kind: "tool", phase: "start", id: "t", tool: "website_go_to_place", args: { place: "tide_pools" }, origin: "o" });
  rec.onEvent({ kind: "tool", phase: "end", id: "t", status: "ok", resultPreview: JSON.stringify({ result: { ok: false, reason: "Pic is away." } }) });
  const done = rec.onEvent({ kind: "run", phase: "end", status: "ok" });
  assert.equal(done.lines[0].ok, false);
  assert.match(done.lines[0].note, /Pic is away/);
  assert.match(trailSummary(done), /something was refused/);
});

test("the top card's mood line names the feelings that stand out", () => {
  assert.equal(moodWords({ hunger: 9, curiosity: 7, energy: 5, contentment: 5 }), "hungry and curious");
  assert.equal(moodWords({ hunger: 2, curiosity: 5, energy: 1, contentment: 6 }), "sleepy");
  assert.equal(moodWords({ hunger: 5, curiosity: 5, energy: 5, contentment: 5 }), "calm");
  assert.equal(moodWords({ hunger: 4, curiosity: 4, energy: 6, contentment: 2 }), "a bit glum");
});

test("the welcome card offers three starters with a prompt each", () => {
  assert.deepEqual(STARTERS.map((s) => s.id), ["build", "visit", "away"]);
  for (const s of STARTERS) {
    assert.ok(s.label && s.prompt && s.icon.startsWith("i-"));
  }
  assert.equal(STARTERS.find((s) => s.id === "away").prompt, "What did you do while I was away?");
});
