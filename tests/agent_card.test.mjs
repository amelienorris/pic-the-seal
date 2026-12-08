import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAgentCard, formatCard } from "../tools/agent_card.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the published agent card matches agent-manifest.json", () => {
  assert.equal(read(".well-known/agent-card.json"), formatCard(buildAgentCard(JSON.parse(read("agent-manifest.json")), JSON.parse(read("pic_the_seal.network.json")))), "Run: npm run build:agent-card");
});

test("the agent card lists the agents in Pic's mind", () => {
  const card = JSON.parse(read(".well-known/agent-card.json"));
  const agents = card["x-agentic-web"].agents;
  assert.deepEqual(agents.map((a) => a.name), ["pic", "architect", "navigator", "diarist"]);
  assert.equal(agents[0].role, "front agent");
  assert.ok(agents.find((a) => a.name === "architect").website_tools.includes("website_build"));
});

test("the agent card has every field an A2A AgentCard requires", () => {
  const card = JSON.parse(read(".well-known/agent-card.json"));
  for (const k of ["name", "description", "version", "supportedInterfaces", "defaultInputModes", "defaultOutputModes", "skills", "capabilities"]) assert.ok(card[k] !== undefined, k);
  for (const i of card.supportedInterfaces) for (const k of ["url", "protocolBinding", "protocolVersion"]) assert.ok(i[k], `interface ${k}`);
  for (const s of card.skills) {
    for (const k of ["id", "name", "description"]) assert.ok(s[k], `skill ${k}`);
    assert.ok(Array.isArray(s.tags) && s.tags.length, "skill tags");
    assert.ok(s.examples.length, `examples for ${s.id}`);
  }
  assert.ok(card.supportedInterfaces[0].url.startsWith("https://"));
});
