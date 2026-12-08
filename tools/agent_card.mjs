// Pic's public agent card: .well-known/agent-card.json, in the A2A AgentCard shape, so
// agent indexes and crawlers that look for an A2A card can find and describe Pic.
//
// It is built from agent-manifest.json, so the two never disagree.
//   node tools/agent_card.mjs           # write .well-known/agent-card.json
//   node tools/agent_card.mjs --check   # exit 1 if the committed card is out of date
//
// Honest limits, also stated in the card: Pic's site is static (GitHub Pages). There is
// no A2A JSON-RPC server to message. Pic runs in the caller's browser through the
// nsdeploy-link partner URL, on the caller's own model key. A strict A2A client can read
// this card but cannot send Pic a task.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CARD_FILE = path.join(ROOT, ".well-known", "agent-card.json");
export const SITE = "https://amelienorris.github.io/pic-the-seal/";
const REPO = "https://github.com/amelienorris/pic-the-seal";

/**
 * Build the card from the site's manifest.
 *
 * :param manifest: agent-manifest.json.
 * :param network: The published network JSON, for the list of agents in Pic's mind.
 * :return: The agent card object.
 */
export function buildAgentCard(manifest, network = null) {
  const net = manifest.networks[0];
  const samples = net.sample_queries || [];
  const pick = (re) => samples.filter((q) => re.test(q));
  const partnerUrl = new URL(net.name, SITE).href;
  const agents = (network?.tools || []).map((a) => ({
    name: a.name,
    role: a.name === net.front_man ? "front agent" : "helper",
    about: a.function?.description || "",
    website_tools: (a.website_tools || []).map((t) => `website_${t}`),
  }));
  return {
    name: manifest.brand,
    description: `${net.description} Other agentic sites can list ${partnerUrl} as a partner; the call runs in the caller's browser on the caller's own model key.`,
    version: "1.0.0",
    url: SITE,
    supportedInterfaces: [
      {
        url: partnerUrl,
        protocolBinding: manifest.linking?.protocol || "nsdeploy-link/v1",
        protocolVersion: "1",
      },
    ],
    provider: { organization: "Pic the seal (Open Agentic Web Challenge entry)", url: REPO },
    iconUrl: new URL("favicon.svg", SITE).href,
    documentationUrl: `${REPO}#readme`,
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    skills: [
      {
        id: "chat",
        name: "Ask about the cove",
        description: "Ask Pic what is happening in the cove: his mood, his journal, the buildings and recent trips. Answers come only from the cove's current state.",
        tags: ["chat", "website-agent"],
        examples: pick(/how are you|free time/i),
      },
      {
        id: "cove",
        name: "Act on the cove",
        description: "On Pic's own site, send Pic to a place, have him do a trick, toss him a fish or have him write a journal entry. The 3D cove updates to match.",
        tags: ["3d-world", "website-actions"],
        examples: pick(/tide pools|sardine|journal/i),
      },
      {
        id: "build",
        name: "Build a structure",
        description: "On Pic's own site, Pic's architect agent designs a small building from simple shapes. The site validates every design before it appears.",
        tags: ["3d-world", "building"],
        examples: pick(/build/i),
      },
      {
        id: "island_trips",
        name: "Visit neighbor sites",
        description: "Pic's navigator agent calls one of three neighbor island sites (each its own agentic website), asks its agent, and records what it returned.",
        tags: ["agent-to-agent", "partners"],
        examples: pick(/visit/i),
      },
      {
        id: "pic_news",
        name: "Read Pic's status (from other sites)",
        description: "Other agentic sites that list Pic as a partner can read his news: mood, newest journal entries, buildings and island trips. Read-only; they can't move him or build.",
        tags: ["agent-to-agent", "read-only"],
        examples: ["What has Pic been up to?"],
      },
    ],
    // Not part of A2A: pointers to the files the open agentic web spec uses.
    "x-agentic-web": {
      manifest: new URL("agent-manifest.json", SITE).href,
      network: new URL(net.hocon.replace(/^\.\//, ""), SITE).href,
      partner_url: partnerUrl,
      front_agent: net.front_man,
      ...(agents.length ? { agents } : {}),
      a2a_endpoint: false,
      note: "Static site: no A2A JSON-RPC endpoint. Use partner_url from another agentic website.",
    },
  };
}

export function formatCard(card) {
  return `${JSON.stringify(card, null, 2)}\n`;
}

async function main() {
  const manifest = JSON.parse(await readFile(path.join(ROOT, "agent-manifest.json"), "utf8"));
  const network = JSON.parse(await readFile(path.join(ROOT, manifest.networks[0].hocon), "utf8"));
  const text = formatCard(buildAgentCard(manifest, network));
  if (process.argv.includes("--check")) {
    const current = await readFile(CARD_FILE, "utf8").catch(() => "");
    if (current !== text) {
      console.error(".well-known/agent-card.json is out of date. Run: npm run build:agent-card");
      process.exitCode = 1;
    } else console.log(".well-known/agent-card.json is up to date.");
    return;
  }
  await writeFile(CARD_FILE, text);
  console.log("Wrote .well-known/agent-card.json");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
