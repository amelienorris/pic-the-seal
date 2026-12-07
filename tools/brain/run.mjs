// Pic's brain job: gives Pic free time while nobody is watching, then saves what he did
// to state/pic_state.json, the shared story every visitor's cove starts from.
//
// It serves the site and the islands on this machine (tools/dev/serve_dev.mjs), opens the
// cove in a headless browser and runs Pic's real agent loop there: the same network, the
// same website_* tools and the same island trips a visitor sees. Nothing a visitor typed
// is involved, so only Pic's own journal, buildings and trips reach the shared file.
//
// Model settings come from the environment, never from the repo:
//   PIC_LLM_KEY       API key for the router (required unless --ollama)
//   PIC_LLM_BASE_URL  OpenAI-compatible router (default: Otari, as in agent-manifest.json)
//   PIC_LLM_MODEL     Model name (default: the network's own)
//
//   node tools/brain/run.mjs                 # real run, writes state/pic_state.json
//   node tools/brain/run.mjs --ollama fake-pic --dry-run   # local check, writes nothing
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkDesign, LIMITS } from "../../js/world/buildings.js";
import { ISLANDS, HOSTED_ORIGIN } from "../../js/world/islands.js";
import { verifySite, compactResult } from "../../js/verify.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const STATE_FILE = path.join(ROOT, "state", "pic_state.json");
const PIC_PORT = 8180;
const ISLAND_PORT = 8181;
const TURN_TIMEOUT_MS = 4 * 60 * 1000;
const MAX_JOURNAL = 60;
const MAX_TRIPS = 40;
const ATTEMPTS = 3;
const FALLBACK_MODEL = "alibaba/qwen3.8-flash";
const MAX_SITE_CHECKS = 24;
// Pic's own public site, as other sites reach it.
const PIC_SITE = `${HOSTED_ORIGIN}/pic-the-seal/`;
const RETRYABLE = /HTTP 5\d\d|HTTP 429|upstream|overloaded|timeout|rate/i;

/** Free-time nudges, picked by the hour so runs vary. Pic still decides for himself. */
export const NUDGES = [
  "You have some free time and nobody is watching. Decide for yourself what you'd like to do, based on your mood and favorite things. Then write a short journal entry about it.",
  "Free time! If you feel curious, maybe visit one of your neighbor islands. Or do whatever you like best right now. Write a short journal entry afterwards, unless you went on a trip: a trip writes its own.",
  "You have the cove to yourself for a while. Maybe build something new, or improve the cove. It's up to you. Write a short journal entry afterwards.",
  "Quiet time in the cove. Wander somewhere, do what a seal does, and write a short journal entry about what you noticed.",
];

export function parseArgs(argv) {
  const opts = { ollama: null, dryRun: false, nudge: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--ollama") opts.ollama = argv[++i] || "gemma4:e4b";
    else if (argv[i] === "--dry-run") opts.dryRun = true;
    else if (argv[i] === "--nudge") opts.nudge = Number(argv[++i]);
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return opts;
}

/**
 * Merge what Pic did in the browser into the shared state. Pure, so tests can check it.
 *
 * :param canon: The current shared state.
 * :param after: App.page.state from the browser after the turn.
 * :param run: {at, model, steps} for "How Pic thinks".
 * :return: The new shared state.
 */
export function mergeCanon(canon, after, run) {
  const next = structuredClone(canon);
  const clean = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
  const knownJ = new Set((canon.journal || []).map((j) => j.id));
  const newJournal = (after.journal || []).filter((j) => j.by === "pic" && !knownJ.has(j.id));
  next.journal = [...(canon.journal || []), ...newJournal.map((j) => clean(j, ["id", "at", "place", "text", "souvenir", "island"]))].slice(-MAX_JOURNAL);
  // Buildings: the page's full list is the truth (Pic may build or take down), but only
  // designs that pass the same checks the page uses are kept.
  next.buildings = [];
  for (const b of after.buildings || []) {
    const check = checkDesign(b.design);
    if (check.ok && next.buildings.length < LIMITS.buildings) next.buildings.push({ id: b.id, at: b.at, design: check.design });
  }
  const knownT = new Set((canon.trips || []).map((t) => t.id));
  const newTrips = (after.trips || []).filter((t) => t.by !== "canon" && !knownT.has(t.id));
  next.trips = [...(canon.trips || []), ...newTrips.map((t) => clean(t, ["id", "at", "island", "souvenir", "story"]))].slice(-MAX_TRIPS);
  const round = (v) => Math.round(Math.min(10, Math.max(0, Number(v) || 0)) * 10) / 10;
  if (after.mood) next.mood = Object.fromEntries(["hunger", "curiosity", "energy", "contentment"].map((k) => [k, round(after.mood[k])]));
  next.last_run = { at: run.at, model: run.model, steps: run.steps.slice(0, 16) };
  next.updated_at = run.at;
  return next;
}

/** The sites Pic checks in his free time: his own site and his neighbor islands. */
export function sitesToCheck() {
  return [PIC_SITE, ...Object.values(ISLANDS).map((i) => i.page)];
}

/**
 * Check each site read-only, as another site's browser would (js/verify.js), and keep the
 * newest result per address. It sends an Origin header and nothing else: no key, no
 * visitor words, no cookies. A site that can't be reached just gets a "no answer" stamp.
 *
 * :param sites: Addresses to check.
 * :param previous: The state's current site_checks.
 * :param options: Passed to verifySite (fetch, now), for tests.
 * :return: {checks, lines}: the new site_checks list and one line per site for the log.
 */
export async function checkSites(sites, previous = [], options = {}) {
  const fresh = [];
  for (const address of sites) {
    const r = await verifySite(address, { origin: HOSTED_ORIGIN, ...options }).catch((e) => ({
      ok: false, address, checked_at: new Date().toISOString(), network: "", front_man: "",
      checks: { manifest: { ok: null }, cors: { ok: null }, network: { ok: null }, front: { ok: null } }, note: `The check failed: ${e.message}`,
    }));
    fresh.push(compactResult(r));
  }
  const seen = new Set(fresh.map((c) => c.address));
  const checks = [...fresh, ...(previous || []).filter((c) => c && !seen.has(c.address))].slice(0, MAX_SITE_CHECKS);
  const lines = fresh.map((c) => `Checked ${c.address}: ${c.ok ? "shipshape" : c.note}`);
  return { checks, lines };
}

/** JSON with short number lists on one line, so building designs stay readable in diffs. */
export function formatState(state) {
  return `${JSON.stringify(state, null, 2).replace(/\[\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\]/g, "[$1, $2, $3]")}\n`;
}

/**
 * One free-time turn in a fresh page. The page starts from the committed shared state,
 * so a failed attempt leaves nothing behind.
 */
async function freeTime(browser, opts, key, nudge, model) {
    const page = await browser.newPage();
    try {
    page.on("pageerror", (e) => console.error("page error:", e.message));
    let url = `http://localhost:${PIC_PORT}/?mind=1`;
    if (opts.ollama) url += `&llm=ollama&ollama_model=${encodeURIComponent(opts.ollama)}`;
    else {
      url += "&llm=brain";
      const settings = { key, router: routerFor(key, process.env.PIC_LLM_BASE_URL), model: model || undefined };
      await page.addInitScript((s) => { globalThis.__PIC_BRAIN__ = s; }, settings);
    }
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(() => window.__nsweb?.engine && document.querySelector("#ns-input"), null, { timeout: 30000 });
    // The job's owner chose the islands, so Pic's own visits are allowed here.
    page.on("dialog", (d) => d.dismiss());
    const consent = setInterval(async () => {
      try {
        const allow = page.getByRole("button", { name: /^Allow$/ });
        if (await allow.count()) await allow.first().click();
      } catch {}
    }, 500);
    console.log(`Free time: ${nudge}`);
    const result = await page.evaluate(async ({ nudge, timeout }) => {
      const trace = window.__nsweb.trace;
      // A plain record of the tools Pic used, in case the panel shows nothing.
      const used = [];
      trace.addEventListener("event", (e) => {
        const d = e.detail;
        if (d.kind === "tool" && d.phase === "end") used.push(`${String(d.tool || "").replace(/^website_/, "").replace(/_/g, " ")}${d.error ? " ✗" : " ✓"}`);
      });
      const done = new Promise((resolve) => {
        trace.addEventListener("event", (e) => {
          if (e.detail.kind === "run" && (e.detail.phase === "end")) resolve(e.detail);
        });
      });
      const input = document.querySelector("#ns-input");
      input.value = nudge;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#ns-send").click();
      const end = await Promise.race([done, new Promise((r) => setTimeout(() => r({ status: "timeout" }), timeout))]);
      // Let Pic finish walking to a lot so a new building is saved, then read his state.
      await new Promise((r) => setTimeout(r, 1500));
      const { App } = await import("/js/app.js");
      const steps = [...document.querySelectorAll("#mind .mind-turn .mind-step")].map((li) => {
        const text = li.querySelector(".mind-text")?.textContent || "";
        const res = li.querySelector(".mind-result")?.textContent || "";
        return `${text}${res ? ` ${res}` : ""}`.trim();
      })
        // Keep what Pic did, without timings or this runner's local addresses.
        .filter((t) => !/^(Thought for|Thinking…|Read .*agent card)/.test(t))
        .map((t) => t.replace(/ \((\d+(\.\d+)?) (ms|s)\)/g, ""));
      const model = window.__nsweb.engine.modelOverride || "";
      const seen = { turns: document.querySelectorAll("#mind .mind-turn").length, panelSteps: steps.length, tools: used.length };
      return { end: { status: end.status, error: end.error || null }, state: JSON.parse(JSON.stringify(App.page.state)), steps: steps.length ? steps : used.map((u) => `Used ${u}`), model, seen };
    }, { nudge, timeout: TURN_TIMEOUT_MS });
    clearInterval(consent);
    return result;
    } finally {
      await page.close();
    }
}

/** A plain-language reason for a failed run, for the Actions log. Exported for tests. */
export function explainFailure(why) {
  if (/third.party/i.test(why)) return `The provider of this model needs third-party data sharing turned on in your Otari organization (${why}). Pick another model with PIC_LLM_MODEL, or turn sharing on in Otari.`;
  if (/HTTP 401|HTTP 403|invalid.*key|unauthori[sz]ed/i.test(why)) return `The AI provider refused the key (${why}). Check the PIC_LLM_KEY secret, and that PIC_LLM_BASE_URL matches the provider the key is for.`;
  if (/HTTP 402|credit|balance|quota/i.test(why)) return `The AI provider says the account is out of credit (${why}). Add credit or raise the key's spending limit.`;
  if (/HTTP 404|model.*not found|unknown model/i.test(why)) return `The provider doesn't know the model (${why}). Set PIC_LLM_MODEL to a model it offers.`;
  if (/HTTP 5\d\d|upstream|overloaded|timeout/i.test(why)) return `The AI provider couldn't answer after ${ATTEMPTS} tries (${why}). This is usually a short outage on their side; the next scheduled run tries again. If it keeps happening, check the account's credit, or set PIC_LLM_MODEL to another model.`;
  return `Pic's turn did not finish: ${why}`;
}

/**
 * The model for each try. Without PIC_LLM_MODEL the first try uses the network's own
 * model, and later tries switch to FALLBACK_MODEL, another Otari model, in
 * case the first model's provider is down.
 */
export function modelForAttempt(attempt, configured) {
  if (configured) return configured;
  return attempt === 1 ? undefined : FALLBACK_MODEL;
}

/** The router for a key: Otari keys from its EU region use its EU address. */
export function routerFor(key, configured) {
  if (configured) return configured;
  return String(key).startsWith("otk_v1_eu_") ? "https://eu.api.otari.ai/api/v1" : "https://api.otari.ai/api/v1";
}

async function waitForServer(url, tries = 50) {
  for (let i = 0; i < tries; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`The local server did not start at ${url}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const key = process.env.PIC_LLM_KEY || "";
  if (!opts.ollama && !key) throw new Error("Set PIC_LLM_KEY (a repository secret in GitHub Actions), or pass --ollama <model> for a local check.");
  const server = spawn(process.execPath, [path.join(ROOT, "tools/dev/serve_dev.mjs")], {
    env: { ...process.env, PIC_PORT: String(PIC_PORT), ISLAND_PORT: String(ISLAND_PORT) },
    stdio: "ignore",
  });
  let browser;
  try {
    // A globally installed Playwright is found by require, not by import.
    const { chromium } = await import("playwright").catch(() => createRequire(import.meta.url)("playwright"));
    await waitForServer(`http://localhost:${PIC_PORT}/agent-manifest.json`);
    const hour = new Date().getUTCHours();
    const nudge = NUDGES[Number.isInteger(opts.nudge) ? opts.nudge % NUDGES.length : hour % NUDGES.length];
    // Software WebGL, so the 3D cove runs on a runner with no GPU.
    browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    let result = null;
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      const model = modelForAttempt(attempt, process.env.PIC_LLM_MODEL);
      if (attempt > 1 && model) console.log(`Using ${model} this time.`);
      result = await freeTime(browser, opts, key, nudge, model);
      if (result.end.status === "ok") break;
      const why = `${result.end.status} ${result.end.error || ""}`.trim();
      if (attempt < ATTEMPTS && RETRYABLE.test(why)) {
        const wait = attempt * 30;
        console.log(`Attempt ${attempt} failed (${why}). Trying again in ${wait} s.`);
        await new Promise((r) => setTimeout(r, wait * 1000));
      } else {
        throw new Error(explainFailure(why));
      }
    }
    for (const s of result.steps) console.log(`  - ${s}`);
    if (!result.seen?.panelSteps) console.log(`How Pic thinks showed no steps (${JSON.stringify(result.seen)}); using the tool list.`);
    if (result.end.status !== "ok") throw new Error(`Pic's turn did not finish: ${result.end.status} ${result.end.error || ""}`);
    const canon = JSON.parse(await readFile(STATE_FILE, "utf8"));
    const next = mergeCanon(canon, result.state, { at: new Date().toISOString(), model: result.model || "the network's default model", steps: result.steps });
    // Pic checks his own site and his neighbors' while he's out. Read-only, and a failure
    // here never stops his story from saving.
    try {
      const { checks, lines } = await checkSites(sitesToCheck(), canon.site_checks);
      next.site_checks = checks;
      for (const l of lines) console.log(`  ${l}`);
    } catch (e) {
      console.log(`Site checks skipped: ${e.message}`);
    }
    const added = next.journal.length - canon.journal.length;
    console.log(`Journal +${added}, buildings ${canon.buildings.length} -> ${next.buildings.length}, trips ${(canon.trips || []).length} -> ${next.trips.length}`);
    if (opts.dryRun) console.log("Dry run: state/pic_state.json not changed.");
    else await writeFile(STATE_FILE, formatState(next));
  } finally {
    await browser?.close();
    server.kill();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
