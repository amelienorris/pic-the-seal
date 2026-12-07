// Build and check every neighbor island's agent network, like npm run build:network does
// for Pic. Each island is its own small site under islands/<id>/.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const { islands } = JSON.parse(readFileSync(new URL("../../islands/islands.json", import.meta.url), "utf8"));
for (const { id } of islands) {
  console.log(`\n== ${id}`);
  execFileSync(process.execPath, [
    "tools/agentify/scripts/build_network.mjs", `islands/${id}/${id}.hocon`,
    "--manifest", `islands/${id}/agent-manifest.json`, "--runtime", "runtime",
  ], { stdio: "inherit" });
}
