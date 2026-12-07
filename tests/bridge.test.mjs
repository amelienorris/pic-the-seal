import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BridgeActions } from "../bridge/bridge-actions.js";

const story = JSON.parse(await readFile(new URL("../state/pic_state.json", import.meta.url), "utf8"));

test("other sites can read only Pic's shared news, from any origin", async () => {
  const shared = [];
  BridgeActions.registerActions({ register: (def) => shared.push(def) });
  assert.equal(shared.length, 1);
  const [news] = shared;
  assert.equal(news.name, "get_pic_news");
  assert.equal(news.effect, "read");
  assert.equal(news.availability, "bridge");
  assert.deepEqual(news.callerOrigins, ["*"]);
  const manifest = JSON.parse(await readFile(new URL("../bridge/agent-manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.actions.module, "./bridge-actions.js");
});

test("Pic's news is short: newest first, at most three entries and trips", () => {
  const journal = Array.from({ length: 5 }, (_, i) => ({ at: `2026-12-0${i + 1}T00:00:00Z`, text: `entry ${i}` }));
  const news = BridgeActions.news({ ...story, journal });
  assert.deepEqual(news.latest_journal.map((j) => j.text), ["entry 4", "entry 3", "entry 2"]);
  assert.ok(news.latest_trips.length <= 3);
  assert.ok(news.buildings.every((b) => typeof b.name === "string"));
  assert.equal("parts" in (news.buildings[0] || {}), false, "only names and notes, not whole designs");
});
