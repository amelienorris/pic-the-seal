import { test } from "node:test";
import assert from "node:assert/strict";
import { readAgentCard } from "../js/atlas.js";

const fakeFetch = (status, body) => async (url) => ({ ok: status === 200, status, url, json: async () => body });

test("the atlas reads a site's agent card from its folder address", async () => {
  let asked = "";
  const r = await readAgentCard("https://partner.example/shop", async (url) => {
    asked = url;
    return fakeFetch(200, { brand: "Shop", networks: [{ name: "shop", front_man: "clerk", sample_queries: ["Hi"] }], actions: { agentTools: ["a", "b"] }, peer_policy: { mode: "closed" } })(url);
  });
  assert.equal(asked, "https://partner.example/shop/agent-manifest.json");
  assert.equal(r.ok, true);
  assert.equal(r.card.actions, 2);
  assert.equal(r.card.frontMan, "clerk");
});

test("the atlas refuses plain http on other hosts, bad addresses and cards with no network", async () => {
  assert.equal((await readAgentCard("http://partner.example/", fakeFetch(200, {}))).ok, false);
  assert.equal((await readAgentCard("not a url", fakeFetch(200, {}))).ok, false);
  assert.equal((await readAgentCard("https://a.example/", fakeFetch(404, {}))).ok, false);
  assert.equal((await readAgentCard("https://a.example/", fakeFetch(200, { networks: [] }))).ok, false);
});

test("text from another site's card is cut to size", async () => {
  const long = "x".repeat(5000);
  const r = await readAgentCard("https://a.example/", fakeFetch(200, { brand: long, networks: [{ name: "n", description: long, sample_queries: [long, 5, long, long, long] }] }));
  assert.equal(r.card.brand.length, 60);
  assert.equal(r.card.description.length, 240);
  assert.equal(r.card.samples.length, 3);
});
