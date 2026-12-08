// Pic's mind as a team of agents: the front agent and its helpers in pic_the_seal.hocon,
// the runtime's per-agent tool lists, and how "How Pic thinks" shows the hand-offs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { filterConfig, AgentNetwork } from "../runtime/kernel.js";
import { buildToolTable, agentMayUseAction } from "../runtime/runner.js";
import { agentPresentationContext } from "../runtime/cruse.js";
import { TEAM, Explain } from "../js/mind.js";

const read = async (rel) => JSON.parse(await readFile(new URL(`../${rel}`, import.meta.url), "utf8"));
const manifest = await read("agent-manifest.json");
const raw = await read("pic_the_seal.network.json");
const config = filterConfig(raw);
const agent = (name) => config.tools.find((t) => t.name === name);

test("the front agent hands bigger jobs to three helpers, and How Pic thinks names them all", () => {
  const network = new AgentNetwork(raw, "pic_the_seal");
  assert.equal(network.findFrontMan(), manifest.networks[0].front_man);
  assert.deepEqual(agent("pic").tools, ["architect", "navigator", "diarist"]);
  assert.deepEqual(TEAM.map((a) => a.id), config.tools.map((t) => t.name));
});

test("every website tool belongs to exactly one job, and no helper can move the seal", () => {
  const local = manifest.actions.agentTools;
  const owners = new Map();
  for (const t of config.tools) {
    assert.ok(Array.isArray(t.website_tools), `${t.name} lists its website tools`);
    for (const name of t.website_tools) {
      if (name === "get_cove_state") continue;
      assert.ok(!owners.has(name), `${name} is held by both ${owners.get(name)} and ${t.name}`);
      owners.set(name, t.name);
    }
  }
  for (const name of local) if (name !== "get_cove_state") assert.ok(owners.has(name), `someone holds ${name}`);
  assert.equal(owners.get("build"), "architect");
  assert.equal(owners.get("set_sail"), "navigator");
  assert.equal(owners.get("write_journal"), "diarist");
  assert.equal(owners.get("go_to_place"), "pic");
});

test("helpers keep their prompts small: few steps, no forms, and no conversation", () => {
  for (const name of ["architect", "navigator", "diarist"]) {
    const t = agent(name);
    assert.ok(t.max_steps <= 6, `${name} max_steps`);
    assert.equal(t.cruse, false);
    assert.equal(agentPresentationContext({ network: { config, getAgentSpec: agent }, isTop: true, frontMan: "pic" }, name), "");
    assert.ok(t.instructions.length < 4000, `${name} instructions stay short`);
  }
  assert.notEqual(agentPresentationContext({ network: { config, getAgentSpec: agent }, isTop: true, frontMan: "pic" }, "pic"), "");
});

test("the runtime gives each agent only the website tools it lists", async () => {
  const actions = manifest.actions.agentTools.map((name) => ({ name, ref: `a:${name}`, availability: "local-only", effect: "read" }));
  const network = new AgentNetwork(raw, "pic_the_seal");
  const ctx = {
    network, manifest, isTop: true, baseOrigin: "http://localhost:8080",
    actions: { catalog: () => actions },
  };
  const names = async (who) => [...(await buildToolTable(ctx, network.getAgentSpec(who), [], null)).toolByName.keys()];
  const architect = await names("architect");
  assert.deepEqual(architect.sort(), ["website_build", "website_get_cove_state", "website_remove_building"]);
  const front = await names("pic");
  assert.ok(front.includes("architect") && front.includes("website_go_to_place") && front.includes("render_cruse"));
  assert.ok(!front.includes("website_build"));
  assert.equal(agentMayUseAction({}, { name: "build" }), true, "an agent without a list keeps every action");
});

test("How Pic thinks explains a hand-off and the helper's report in plain words", () => {
  const ex = new Explain();
  assert.match(ex.toolStart("architect", { request: "Build a lookout" }), /Handed the job to the architect: "Build a lookout"/);
  const r = ex.toolEnd("architect", { resultPreview: JSON.stringify({ text: "Built Gull Lookout on the east dune." }) });
  assert.equal(r.ok, true);
  assert.match(r.text, /The architect reported: "Built Gull Lookout/);
  assert.match(ex.modelEnd({ toolCalls: ["navigator"], durationMs: 900 }), /hand it to the navigator/);
  assert.match(ex.cloud("diarist"), /diarist/);
});
