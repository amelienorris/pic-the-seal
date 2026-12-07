// Pic's quick site check from the command line: the same four checks as the atlas stamp
// (js/verify.js). For a full report on calling a partner, use
// tools/agentify/scripts/check_partner.mjs.
//
//   npm run check:site -- https://some-site.example/ [more addresses]
import { verifySite, stampFor } from "../js/verify.js";

const addresses = process.argv.slice(2);
if (!addresses.length) {
  console.error("Usage: npm run check:site -- <site address> [more addresses]");
  process.exit(2);
}
let failed = 0;
for (const address of addresses) {
  const r = await verifySite(address, { origin: "https://amelienorris.github.io" });
  console.log(`${stampFor(r).label}  ${address}`);
  for (const [name, c] of Object.entries(r.checks)) console.log(`  ${c.ok === true ? "✓" : c.ok === false ? "✗" : "·"} ${name}: ${c.note}`);
  if (!r.ok) failed += 1;
}
process.exitCode = failed ? 1 : 0;
