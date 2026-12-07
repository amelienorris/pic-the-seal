// Pic's neighbor islands: small agentic websites of their own (see islands/islands.json).
// Pic visits one by diving through its portal buoy at the mouth of the cove, while the
// agent asks the island's own agent through the partner tool listed in pic_the_seal.hocon.
import data from "../../islands/islands.json" with { type: "json" };

/**
 * The model-facing tool name the runtime gives a partner network URL
 * (runtime/runner.js: safeName of the URL's path).
 */
export function partnerToolName(url) {
  const path = new URL(url).pathname.replace(/^\//, "");
  return path.replace(/[^A-Za-z0-9_]/g, "_").replace(/^_+/, "").slice(0, 60) || "tool";
}

/** Islands by id, each with its hosted network URL and tool name. */
export const ISLANDS = Object.fromEntries(
  data.islands.map((island) => {
    const url = `${data.hosted_origin}${data.path}${island.id}/${island.id}`;
    const page = `${data.hosted_origin}${data.path}${island.id}/`;
    return [island.id, { ...island, url, page, tool: partnerToolName(url) }];
  }),
);

export const HOSTED_ORIGIN = data.hosted_origin;
