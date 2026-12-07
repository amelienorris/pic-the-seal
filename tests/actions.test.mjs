import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ActionRegistry, validateData } from "../runtime/actions.js";
import { registerActions } from "../site-actions.js";
import { App, PicPage } from "../js/app.js";

const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));

function registry() {
  const reg = new ActionRegistry();
  const scope = { base: "http://localhost:8080/", network: "pic_the_seal" };
  registerActions({ register: (d) => reg.register(scope, d) });
  return reg;
}

/** A stand-in for the 3D world that records what Pic was told to do. */
function stubWorld() {
  const calls = [];
  return {
    calls,
    hour: 12,
    pic: { placeId: "beach", mode: "idle" },
    goTo(id) { calls.push(["goTo", id]); this.pic.mode = "move"; return true; },
    goToLot(lot, done) { calls.push(["goToLot", lot]); done(); return true; },
    addBuilding(rec) { calls.push(["addBuilding", rec.id]); },
    removeBuilding(id) { calls.push(["removeBuilding", id]); },
    doTrick(t) { calls.push(["trick", t]); return true; },
    feed() { calls.push(["feed"]); },
    say(text) { calls.push(["say", text]); },
    status() { return { mode: this.pic.mode, place: this.pic.placeId, doing: "hanging out", swimming: false }; },
  };
}

function freshPage() {
  const page = new PicPage();
  page.state = { ...page.state, journal: [], offerings: [], buildings: [], likes: {} };
  page.world = stubWorld();
  return page;
}

test("the runtime accepts every action schema, and the manifest lists exactly them", () => {
  const names = registry().catalog({ base: "http://localhost:8080/", network: "pic_the_seal" }).map((a) => a.name).sort();
  assert.deepEqual(names, [...manifest.actions.agentTools].sort());
});

test("the build schema accepts the example hut from the agent instructions", () => {
  const reg = registry();
  const build = reg.catalog({ base: "http://localhost:8080/", network: "pic_the_seal" }).find((a) => a.name === "build");
  validateData(build.inputSchema, {
    name: "Hut", lot: "dune_west",
    parts: [{ shape: "box", size: [3, 2, 3], at: [0, 0, 0], ink: "cream" }, { shape: "wedge", size: [3.4, 1.2, 3.4], at: [0, 2, 0], ink: "pink" }],
  });
  assert.throws(() => validateData(build.inputSchema, { name: "Hut", lot: "dune_west", parts: [{ shape: "box", size: [1, 1], at: [0, 0, 0], ink: "cream" }] }));
});

test("get_cove_state returns plain JSON with places and free lots", () => {
  const page = freshPage();
  const st = JSON.parse(JSON.stringify(page.getState()));
  assert.ok(st.places.some((p) => p.id === "tide_pools"));
  assert.ok(st.building.lots.every((l) => l.building === null));
  assert.equal(typeof st.pic.mood.hunger, "number");
});

test("building on a lot works once, then the lot is taken", () => {
  const page = freshPage();
  const design = { name: "Shell Shack", lot: "meadow", parts: [{ shape: "dome", size: [2, 1, 2], at: [0, 0, 0], ink: "teal" }] };
  assert.equal(page.build(design).ok, true);
  assert.equal(page.state.buildings.length, 1);
  const again = page.build(design);
  assert.equal(again.ok, false);
  assert.match(again.reason, /already has a building/);
  assert.equal(page.removeBuilding(page.state.buildings[0].id).ok, true);
  assert.equal(page.state.buildings.length, 0);
});

test("feeding lowers hunger and remembers the attached word", () => {
  const page = freshPage();
  page.state.mood.hunger = 8;
  const r = page.feedFish("sardine", "Lighthouses");
  assert.equal(r.ok, true);
  assert.ok(page.state.mood.hunger <= 5.01);
  assert.ok(page.state.likes.lighthouses > 0);
  assert.equal(page.feedFish("steak").ok, false);
});

test("journal entries need real text, and unknown places are refused", () => {
  const page = freshPage();
  assert.equal(page.writeJournal("hi").ok, false);
  assert.equal(page.writeJournal("I swam through the kelp today and it tickled.", "kelp leaf", "mars").ok, false);
  const ok = page.writeJournal("I swam through the kelp today and it tickled.", "kelp leaf", "kelp_forest");
  assert.equal(ok.ok, true);
  assert.equal(page.state.journal.at(-1).souvenir, "kelp leaf");
});

test("unknown places and tricks are refused without moving Pic", () => {
  const page = freshPage();
  assert.equal(page.goToPlace("moon").ok, false);
  assert.equal(page.doTrick("backflip").ok, false);
  assert.equal(page.doTrick("splash").ok, false); // not swimming
  assert.equal(page.world.calls.filter(([c]) => c === "goTo" || c === "trick").length, 0);
  assert.equal(App.page instanceof PicPage, true);
});
