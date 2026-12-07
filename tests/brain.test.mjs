import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeCanon, formatState, parseArgs, NUDGES } from "../tools/brain/run.mjs";

const canon = {
  version: 1, updated_at: "2026-12-07T01:00:00Z",
  mood: { hunger: 4, curiosity: 7, energy: 7, contentment: 6 },
  journal: [{ id: "j1", at: "2026-12-07T01:00:00Z", place: "beach", text: "First day." }],
  buildings: [{ id: "b1", at: "2026-12-07T01:00:00Z", design: { name: "Hut", lot: "dune_east", parts: [{ shape: "box", size: [3, 2, 3], at: [0, 0, 0], ink: "cream" }] } }],
};
const run = { at: "2026-12-07T09:00:00Z", model: "m", steps: ["Looked around the cove."] };

test("only Pic's own new entries reach the shared story, never offerings or canon copies", () => {
  const after = {
    mood: { hunger: 3.333, curiosity: 12, energy: -1, contentment: 6 },
    journal: [{ ...canon.journal[0], by: "canon" }, { id: "j2", at: run.at, place: "pier", text: "I built a thing!", by: "pic", extra: "dropped" }],
    offerings: [{ at: run.at, kind: "herring", note: "a visitor's words" }],
    buildings: [canon.buildings[0], { id: "b2", at: run.at, design: { name: "Tower", lot: "meadow", parts: [{ shape: "cylinder", size: [1, 4, 1], at: [0, 0, 0], ink: "pink" }] } }],
    trips: [{ id: "t1", at: run.at, island: "gull_market", souvenir: "Rope bracelet", story: "Fun!", by: "pic" }],
  };
  const next = mergeCanon(canon, after, run);
  assert.deepEqual(next.journal.map((j) => j.id), ["j1", "j2"]);
  assert.equal(next.journal[1].extra, undefined);
  assert.equal(next.offerings, undefined);
  assert.deepEqual(next.buildings.map((b) => b.id), ["b1", "b2"]);
  assert.equal(next.trips.length, 1);
  assert.deepEqual(next.mood, { hunger: 3.3, curiosity: 10, energy: 0, contentment: 6 });
  assert.equal(next.updated_at, run.at);
  assert.deepEqual(next.last_run.steps, run.steps);
  assert.equal(canon.journal.length, 1, "the input is not changed");
});

test("a building Pic took down leaves the shared story, and a bad design never enters it", () => {
  const after = { journal: [], buildings: [{ id: "bad", at: run.at, design: { name: "", lot: "nowhere", parts: [] } }], trips: [] };
  const next = mergeCanon(canon, after, run);
  assert.deepEqual(next.buildings, []);
});

test("state files keep number lists on one line", () => {
  assert.match(formatState({ a: [1, 2.5, -3] }), /"a": \[1, 2.5, -3\]/);
});

test("arguments and nudges", () => {
  assert.deepEqual(parseArgs(["--ollama", "x", "--dry-run"]), { ollama: "x", dryRun: true, nudge: null, plan: null });
  assert.equal(parseArgs(["--plan", "explore"]).plan, "explore");
  assert.throws(() => parseArgs(["--plan", "nap"]));
  assert.throws(() => parseArgs(["--key", "secret"]));
  assert.ok(NUDGES.length >= 3);
});

test("failures are explained in plain words, and EU Otari keys use the EU router", async () => {
  const { explainFailure, routerFor } = await import("../tools/brain/run.mjs");
  assert.match(explainFailure('error LLM HTTP 502: {"detail":"All upstream providers failed"}'), /short outage/);
  assert.match(explainFailure("error LLM HTTP 401: bad key"), /refused the key/);
  assert.match(explainFailure("error LLM HTTP 404: model not found"), /PIC_LLM_MODEL/);
  assert.equal(routerFor("otk_v1_eu_abc", ""), "https://eu.api.otari.ai/api/v1");
  assert.equal(routerFor("otk_abc", ""), "https://api.otari.ai/api/v1");
  assert.equal(routerFor("otk_abc", "https://openrouter.ai/api/v1"), "https://openrouter.ai/api/v1");
});

test("later tries fall back to another model only when none is configured", async () => {
  const { modelForAttempt } = await import("../tools/brain/run.mjs");
  assert.equal(modelForAttempt(1, ""), undefined);
  assert.equal(modelForAttempt(2, ""), "alibaba/qwen3.8-flash");
  assert.equal(modelForAttempt(2, "my/model"), "my/model");
});
