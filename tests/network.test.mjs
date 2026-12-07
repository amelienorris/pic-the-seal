import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

test("the published network matches pic_the_seal.hocon and passes the build checks", () => {
  const out = execFileSync("node", ["tools/agentify/scripts/build_network.mjs", "pic_the_seal.hocon", "--manifest", "agent-manifest.json", "--check"], { cwd: root, encoding: "utf8" });
  assert.doesNotMatch(out, /WARNING|ERROR/);
});
