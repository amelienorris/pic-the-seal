// Pic's site check: is another agentic website healthy enough to visit?
//
// Given a site's address, it reads only that site's public files, the way a calling
// browser would, and checks four things:
//   manifest  agent-manifest.json loads, is JSON and lists a network
//   cors      other sites may read it (Access-Control-Allow-Origin)
//   network   the network file loads, parses and passes the runtime's own validation
//   front     the front agent the manifest names exists in that network
//
// It never runs the site's agents, sends no visitor words and no model key, and keeps
// no cookies (credentials: "omit"). The same code runs in the atlas (in the visitor's
// browser) and in Pic's brain job (in Node), so a stamp means the same thing in both.
// tools/agentify/scripts/check_partner.mjs is the long-form check for site owners.
import { parseHocon } from "../runtime/hocon.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";

export const CHECKS = ["manifest", "cors", "network", "front"];
const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 15000;
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

/**
 * Where a site's manifest lives, and which network the address names, if any.
 *
 * Accepts a folder (https://site.example/app/), a manifest URL
 * (…/agent-manifest.json) or a network URL (…/app/network_name).
 *
 * :param address: What the visitor or the brain job gave.
 * :return: {manifestUrl, folder, network} or {error}.
 */
export function siteTarget(address) {
  let url;
  try {
    url = new URL(String(address || "").trim());
  } catch {
    return { error: "That isn't a full web address. It should start with https://" };
  }
  if (!["https:", "http:"].includes(url.protocol)) return { error: "Only http and https addresses work." };
  if (url.protocol === "http:" && !LOOPBACK.includes(url.hostname)) return { error: "Use the https address of the site." };
  url.search = "";
  url.hash = "";
  if (url.pathname.endsWith("/agent-manifest.json")) {
    return { manifestUrl: url.href, folder: new URL("./", url).href, network: null };
  }
  if (url.pathname.endsWith("/")) {
    return { manifestUrl: new URL("agent-manifest.json", url).href, folder: url.href, network: null };
  }
  const last = url.pathname.split("/").pop();
  // A last segment with a dot is a file; without one it may be a network name or a folder.
  if (last.includes(".")) return { error: "Give the site's folder, its agent-manifest.json or its network address." };
  const folder = new URL("./", url).href;
  return { manifestUrl: new URL("agent-manifest.json", folder).href, folder, network: last, alsoFolder: `${url.href}/` };
}

async function getText(fetchImpl, url, origin) {
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const opts = { credentials: "omit", cache: "no-cache", redirect: "follow", signal: ctrl?.signal };
    // In Node nothing enforces CORS, so the brain job sends an Origin and reads the header itself.
    if (origin) opts.headers = { Origin: origin };
    const res = await fetchImpl(url, opts);
    const text = res.ok ? (await res.text()).slice(0, MAX_BYTES) : "";
    return { res, text };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Check one site.
 *
 * :param address: The site's folder, manifest or network address.
 * :param options.fetch: fetch to use (a stand-in in tests).
 * :param options.origin: Send this Origin and check the CORS header (Node). In a browser,
 *   leave it out: a cross-origin read that succeeds already passed CORS.
 * :param options.now: A clock, for tests.
 * :return: {ok, address, checked_at, checks: {manifest, cors, network, front}, network, front_man, note}
 *   Each check is {ok: true|false|null, note}; null means it could not be reached.
 */
export async function verifySite(address, { fetch: fetchImpl = globalThis.fetch, origin = null, now = () => new Date() } = {}) {
  const checks = Object.fromEntries(CHECKS.map((c) => [c, { ok: null, note: "Not checked." }]));
  const out = { ok: false, address: String(address || "").trim(), checked_at: now().toISOString(), checks, network: "", front_man: "", note: "" };
  const done = (note) => {
    out.ok = CHECKS.every((c) => checks[c].ok === true);
    out.note = note || (out.ok ? "Manifest, network and front agent all check out." : CHECKS.map((c) => checks[c]).find((c) => c.ok === false)?.note || "Some checks couldn't run.");
    return out;
  };
  const target = siteTarget(address);
  if (target.error) {
    checks.manifest = { ok: false, note: target.error };
    return done();
  }

  // 1. The manifest. A network address may also be a folder, so try that second.
  let tried = [target.manifestUrl];
  if (target.alsoFolder) tried.push(new URL("agent-manifest.json", target.alsoFolder).href);
  let got = null;
  let manifestUrl = "";
  let reachError = "";
  for (const url of tried) {
    try {
      const r = await getText(fetchImpl, url, origin);
      if (r.res.ok) {
        got = r;
        manifestUrl = url;
        if (url !== target.manifestUrl) target.network = null;
        break;
      }
      reachError = `No agent card at ${new URL(url).pathname} (HTTP ${r.res.status}).`;
    } catch {
      // In a browser a CORS refusal looks just like a network error.
      reachError = origin
        ? `Couldn't reach ${new URL(url).host}.`
        : `Couldn't read ${new URL(url).host}'s agent card. It may be down, or it may not let other sites read it (CORS).`;
    }
  }
  if (!got) {
    checks.manifest = { ok: false, note: reachError };
    return done();
  }
  let manifest;
  try {
    manifest = JSON.parse(got.text);
  } catch {
    checks.manifest = { ok: false, note: "Its agent-manifest.json isn't valid JSON." };
    return done();
  }
  const networks = Array.isArray(manifest?.networks) ? manifest.networks.filter((n) => n && typeof n.name === "string" && n.name) : [];
  const entry = target.network ? networks.find((n) => n.name === target.network) : networks[0];
  if (!entry) {
    checks.manifest = {
      ok: false,
      note: target.network ? `Its manifest lists no network named "${target.network}".` : "Its agent card lists no agent network.",
    };
    return done();
  }
  checks.manifest = { ok: true, note: `Lists network ${entry.name}.` };
  out.network = String(entry.name).slice(0, 60);
  out.front_man = typeof entry.front_man === "string" ? entry.front_man.slice(0, 40) : "";

  // 2. CORS.
  checks.cors = corsCheck(got.res, manifestUrl, origin);

  // 3. The network file, checked the way a caller's runtime checks it before running it.
  let network = null;
  if (typeof entry.hocon !== "string" || !entry.hocon) {
    checks.network = { ok: false, note: `The manifest names no network file for ${entry.name}.` };
  } else {
    let netUrl;
    try {
      netUrl = new URL(entry.hocon, manifestUrl);
    } catch {
      netUrl = null;
    }
    if (!netUrl || !["https:", "http:"].includes(netUrl.protocol)) {
      checks.network = { ok: false, note: "Its network file address isn't a web address." };
    } else {
      try {
        const r = await getText(fetchImpl, netUrl.href, origin);
        if (!r.res.ok) checks.network = { ok: false, note: `Its network file answered HTTP ${r.res.status}.` };
        else {
          const config = parseHocon(r.text);
          network = new AgentNetwork(config, entry.name);
          const errors = validateNetwork(network).errors;
          checks.network = errors.length
            ? { ok: false, note: `Its network fails validation: ${String(errors[0]).slice(0, 160)}` }
            : { ok: true, note: "Its network file loads and passes validation." };
          if (checks.cors.ok && origin) {
            const c = corsCheck(r.res, netUrl.href, origin);
            if (!c.ok) checks.cors = { ok: false, note: `Its network file ${c.note.replace(/^It /, "")}` };
          }
        }
      } catch (e) {
        checks.network = network
          ? { ok: false, note: `Its network couldn't be checked: ${String(e?.message || e).slice(0, 120)}` }
          : { ok: false, note: e instanceof SyntaxError || /parse|hocon/i.test(String(e?.message)) ? "Its network file doesn't parse." : `Couldn't read its network file.` };
      }
    }
  }

  // 4. The front agent.
  if (network) {
    let found = "";
    try {
      found = network.findFrontMan() || "";
    } catch {
      found = "";
    }
    if (out.front_man && !network.getAgentSpec(out.front_man)) checks.front = { ok: false, note: `The manifest names front agent ${out.front_man}, but the network has no agent by that name.` };
    else if (!out.front_man && !found) checks.front = { ok: false, note: "The network has no front agent." };
    else if (out.front_man && found && found !== out.front_man) checks.front = { ok: false, note: `The manifest names ${out.front_man} as front agent, but the network's front agent is ${found}.` };
    else {
      out.front_man = out.front_man || String(found).slice(0, 40);
      checks.front = { ok: true, note: `Front agent ${out.front_man} is there.` };
    }
  }
  return done();
}

function corsCheck(res, url, origin) {
  if (!origin) return { ok: true, note: "Other sites can read its files." };
  if (new URL(url).origin === origin) return { ok: true, note: "Same site, so CORS isn't needed." };
  const allowed = res.headers?.get?.("access-control-allow-origin");
  if (allowed && (allowed.trim() === "*" || allowed.trim() === origin)) return { ok: true, note: "Other sites can read its files." };
  return { ok: false, note: allowed ? `It only lets ${allowed} read its files, so other sites' browsers can't.` : "It sends no Access-Control-Allow-Origin header, so other sites' browsers can't read it." };
}

/** The stamp text for a result: what the atlas prints on a card. */
export function stampFor(result) {
  if (!result) return { label: "NOT CHECKED", tone: "muted" };
  if (result.ok) return { label: "SHIPSHAPE", tone: "ok" };
  const reached = result.checks?.manifest?.ok === true;
  return reached ? { label: "NEEDS A LOOK", tone: "warn" } : { label: "NO ANSWER", tone: "bad" };
}

/** A small copy of a result for state/pic_state.json: no headers, no bodies. */
export function compactResult(result) {
  return {
    address: result.address.slice(0, 200),
    checked_at: result.checked_at,
    ok: result.ok,
    network: result.network,
    front_man: result.front_man,
    checks: Object.fromEntries(CHECKS.map((c) => [c, result.checks[c].ok])),
    note: String(result.note || "").slice(0, 200),
  };
}
