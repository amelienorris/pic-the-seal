// Point Pic at the islands' host. Rewrites every place that names the islands' public
// address, then rebuilds Pic's network:
//   - islands/islands.json: hosted_origin and path
//   - pic_the_seal.hocon: the partner URLs, link_labels and the tool names in trip_guide
//   - agent-manifest.json: allowed_peers
//
//   npm run islands:host -- https://pic-islands.pages.dev            # path defaults to /islands/
//   npm run islands:host -- https://amelienorris.github.io /pic-the-seal/islands/
//
// Run `npm test` afterwards: tests/islands.test.mjs checks that all of these agree.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { partnerToolName } from "../../js/world/islands.js";

const [originArg, pathArg = "/islands/"] = process.argv.slice(2);
if (!originArg) {
  console.error("Usage: npm run islands:host -- <https://origin> [path, default /islands/]");
  process.exit(2);
}
const origin = new URL(originArg).origin;
if (!origin.startsWith("https://")) {
  console.error(`The islands need an https address, not ${origin}.`);
  process.exit(2);
}
const path = `/${pathArg.replace(/^\/+|\/+$/g, "")}/`.replace(/^\/\/$/, "/");

const file = (rel) => new URL(`../../${rel}`, import.meta.url);
const registry = JSON.parse(readFileSync(file("islands/islands.json"), "utf8"));
const urlFor = (o, p, id) => `${o}${p}${id}/${id}`;

let hocon = readFileSync(file("pic_the_seal.hocon"), "utf8");
for (const { id } of registry.islands) {
  const before = urlFor(registry.hosted_origin, registry.path, id);
  const after = urlFor(origin, path, id);
  if (!hocon.includes(before)) throw new Error(`pic_the_seal.hocon does not name ${before}; fix it by hand first.`);
  hocon = hocon.split(before).join(after);
  hocon = hocon.split(partnerToolName(before)).join(partnerToolName(after));
}

const manifest = JSON.parse(readFileSync(file("agent-manifest.json"), "utf8"));
manifest.allowed_peers = [origin];

const previous = `${registry.hosted_origin}${registry.path}`;
registry.hosted_origin = origin;
registry.path = path;

writeFileSync(file("pic_the_seal.hocon"), hocon);
writeFileSync(file("agent-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
writeFileSync(file("islands/islands.json"), `${JSON.stringify(registry, null, 2)}\n`);
console.log(`Islands moved: ${previous} -> ${origin}${path}`);

execFileSync(process.execPath, [
  "tools/agentify/scripts/build_network.mjs", "pic_the_seal.hocon", "--manifest", "agent-manifest.json",
], { stdio: "inherit", cwd: new URL("../../", import.meta.url) });
