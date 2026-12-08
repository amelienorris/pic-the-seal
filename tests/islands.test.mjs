// Pic's neighbor islands: the registry, the island sites, Pic's partner tools and trips.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { ISLANDS, HOSTED_ORIGIN, partnerToolName } from "../js/world/islands.js";
import { PicPage } from "../js/app.js";
import { Explain } from "../js/mind.js";
import { filterConfig } from "../runtime/kernel.js";

const read = async (rel) => JSON.parse(await readFile(new URL(`../${rel}`, import.meta.url), "utf8"));
const manifest = await read("agent-manifest.json");
// Placeholders such as {trip_guide} expand in the runtime, as here.
const network = filterConfig(await read("pic_the_seal.network.json"));
// Trips are the navigator's job: it holds the island partner tools.
const navigator = network.tools.find((t) => t.name === "navigator");

test("Pic's network lists every island as a labeled partner, and the manifest allows their origin", () => {
  const urls = Object.values(ISLANDS).map((i) => i.url).sort();
  assert.deepEqual([...navigator.tools].sort(), urls);
  for (const island of Object.values(ISLANDS)) {
    assert.equal(network.link_labels[island.url], island.name);
    assert.ok(navigator.instructions.includes(island.tool), `instructions name ${island.tool}`);
  }
  assert.deepEqual(manifest.allowed_peers, [HOSTED_ORIGIN]);
  assert.equal(new URL(HOSTED_ORIGIN).origin, HOSTED_ORIGIN, "hosted_origin is a bare origin");
  assert.equal(manifest.peer_policy.mode, "closed");
});

test("the islands live on their own site, so a trip crosses a real site boundary", async () => {
  const card = await read(".well-known/agent-card.json");
  assert.notEqual(new URL(card.url).origin, HOSTED_ORIGIN, "Pic and the islands have different origins");
  const headers = await readFile(new URL("../_headers", import.meta.url), "utf8");
  assert.match(headers, /^\/\*\n\s+Access-Control-Allow-Origin: \*$/m, "the islands' host lets Pic's page read their agent files");
  for (const island of Object.values(ISLANDS)) {
    const html = await readFile(new URL(`../islands/${island.id}/index.html`, import.meta.url), "utf8");
    assert.ok(html.includes(`href="${card.url}"`), `${island.id} links back to Pic's real site`);
  }
});

test("tool names follow the runtime's rule and fit its 60-character limit", () => {
  assert.equal(partnerToolName("https://x.example/a-b/c/d"), "a_b_c_d");
  for (const island of Object.values(ISLANDS)) assert.ok(island.tool.length < 60, island.tool);
});

test("each island is a complete small agent site with a souvenir rule", async () => {
  for (const island of Object.values(ISLANDS)) {
    const m = await read(`islands/${island.id}/agent-manifest.json`);
    assert.equal(m.networks.length, 1);
    assert.equal(m.networks[0].name, island.id, "the network name is the last part of the partner URL");
    assert.equal(m.peer_policy.mode, "closed");
    const net = filterConfig(await read(`islands/${island.id}/${island.id}.network.json`));
    const keeper = net.tools.find((t) => t.name === m.networks[0].front_man);
    assert.match(keeper.instructions, /SOUVENIR:/);
    assert.match(keeper.instructions, /personal details/);
    await access(new URL(`../islands/${island.id}/index.html`, import.meta.url));
  }
});

function tripPage() {
  const page = new PicPage();
  page.state = { ...page.state, journal: [], trips: [], trip: null, mood: { hunger: 4, curiosity: 8, energy: 7, contentment: 5 } };
  const calls = [];
  page.world = {
    calls,
    pic: { placeId: "buoy_lookout", mode: "idle" },
    buoyPosition: (i) => ({ x: i, z: 30 }),
    markTarget: () => {},
    sailTo(i, name, done) { calls.push(["sailTo", i]); this.pic.mode = "away"; done(); },
    surface(i) { calls.push(["surface", i]); this.pic.mode = "move"; },
    lookOutToSea() {},
    lookAtCove() {},
    goTo() { return true; },
    say(t) { calls.push(["say", t]); },
    status() { return { mode: this.pic.mode, place: "buoy_lookout", doing: "x", swimming: true }; },
  };
  return page;
}

test("a trip: set sail, refuse other errands while away, come home with a souvenir and a journal entry", () => {
  const page = tripPage();
  assert.equal(page.comeHome("gull_market", "x", "y").ok, false, "cannot come home before leaving");
  assert.equal(page.setSail("atlantis").ok, false);
  const go = page.setSail("gull_market");
  assert.equal(go.ok, true);
  assert.ok(go.next.includes(ISLANDS.gull_market.tool), "the next step names the island's tool");
  assert.equal(page.setSail("otter_observatory").ok, false, "one trip at a time");
  assert.match(page.goToPlace("beach").reason, /away visiting Gull Market/);
  assert.equal(page.comeHome("tidewater_library", "x", "y").ok, false, "wrong island");
  const back = page.comeHome("gull_market", '"Sea glass marble"', "Gus gave me a sea glass marble. It's green!");
  assert.equal(back.ok, true);
  assert.equal(page.state.trip, null);
  assert.equal(page.state.trips[0].souvenir, "Sea glass marble", "quotes are trimmed");
  assert.equal(page.state.journal.at(-1).island, "gull_market");
  assert.equal(page.getState().islands.find((i) => i.id === "gull_market").visits, 1);
  assert.deepEqual(page.world.calls.filter((c) => c[0] !== "say"), [["sailTo", 1], ["surface", 1]]);
});

test("a trip that failed still brings Pic home, with no souvenir and no visit counted", () => {
  const page = tripPage();
  page.setSail("tidewater_library");
  const back = page.comeHome("tidewater_library", "", "");
  assert.equal(back.ok, true);
  assert.equal(page.state.journal.length, 0);
  assert.equal(page.getState().islands.find((i) => i.id === "tidewater_library").visits, 0);
});

test("too sleepy to sail", () => {
  const page = tripPage();
  page.state.mood.energy = 1;
  assert.equal(page.setSail("gull_market").ok, false);
});

test("How Pic thinks explains island calls and their replies in plain words", () => {
  const gull = ISLANDS.gull_market.tool;
  const ex = new Explain(new Map([[gull, { name: "Gull Market" }]]));
  assert.match(ex.toolStart(gull, { request: "Hi Gus!" }), /Asked Gull Market's agent: "Hi Gus!"/);
  const r = ex.toolEnd(gull, { resultPreview: JSON.stringify({ text: "Squawk!\nSOUVENIR: Rope bracelet" }) });
  assert.equal(r.ok, true);
  assert.match(r.text, /Squawk! SOUVENIR: Rope bracelet/);
  assert.match(ex.toolEnd("website_build", { resultPreview: JSON.stringify({ result: { ok: false, reason: "Lot taken" } }) }).text, /Not done: Lot taken/);
  assert.match(ex.toolStart("website_go_to_place", { place: "tide_pools" }), /go to the tide pools/);
  assert.match(ex.modelEnd({ toolCalls: ["website_set_sail"], durationMs: 1500 }), /1\.5 s, then decided to: set sail/);
});
