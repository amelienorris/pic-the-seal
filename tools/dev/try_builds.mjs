// Asks Pic to build things through his real chat (front agent -> architect -> website_build)
// and saves a picture of each result, to see how well a model builds.
//
//   node tools/dev/try_builds.mjs out/ "make a seal friend" "build a lighthouse" "build a snowman"
//   node tools/dev/try_builds.mjs out/ --ollama qwen3:8b "build a snowman"
//
// With no --ollama it uses the page's default model: Pic's free chat, which accepts pages
// served from localhost:8080, so each prompt spends a few of the free chat's calls. Each
// prompt starts from a fresh cove. Writes out/designs.json and one picture per building
// (tools/dev/build_preview.mjs). Needs Playwright.
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORT = 8080;
const TURN_MS = 4 * 60 * 1000;
const args = process.argv.slice(2);
const outDir = args.shift();
let ollama = null;
const prompts = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--ollama") ollama = args[++i];
  else prompts.push(args[i]);
}
if (!outDir || !prompts.length) {
  console.error('Usage: node tools/dev/try_builds.mjs out-folder [--ollama model] "make a seal friend" ...');
  process.exit(2);
}

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = await import("playwright")); }

await mkdir(outDir, { recursive: true });
const server = spawn(process.execPath, [path.join(ROOT, "tools/dev/serve_dev.mjs")], {
  env: { ...process.env, PIC_PORT: String(PORT) }, stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
const designs = [];
try {
  for (const prompt of prompts) {
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    const page = await context.newPage();
    page.on("dialog", (d) => d.dismiss());
    let url = `http://localhost:${PORT}/?mind=1`;
    if (ollama) url += `&llm=ollama&ollama_model=${encodeURIComponent(ollama)}`;
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(() => window.__nsweb?.engine && document.querySelector("#ns-input"), null, { timeout: 30000 });
    const started = Date.now();
    const result = await page.evaluate(async ({ prompt, timeout }) => {
      const trace = window.__nsweb.trace;
      const errors = [];
      trace.addEventListener("event", (e) => {
        const d = e.detail;
        if (d.kind === "tool" && d.phase === "end" && /website_build/.test(d.tool || "") && d.error) errors.push(String(d.error).slice(0, 200));
      });
      const done = new Promise((resolve) => trace.addEventListener("event", (e) => {
        if (e.detail.kind === "run" && e.detail.phase === "end") resolve(e.detail);
      }));
      const input = document.querySelector("#ns-input");
      input.value = prompt;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#ns-send").click();
      const end = await Promise.race([done, new Promise((r) => setTimeout(() => r({ status: "timeout" }), timeout))]);
      const { App } = await import("/js/app.js");
      return { status: end.status, errors, buildings: App.page.state.buildings.filter((b) => b.by === "pic").map((b) => b.design) };
    }, { prompt, timeout: TURN_MS });
    const secs = Math.round((Date.now() - started) / 1000);
    if (!result.buildings.length) console.log(`"${prompt}": no building (${result.status}, ${secs}s) ${result.errors.join(" | ")}`);
    for (const design of result.buildings) {
      console.log(`"${prompt}": ${design.name}, ${design.parts.length} parts (${secs}s)`);
      designs.push({ label: prompt, design });
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.kill();
}
const file = path.join(outDir, "designs.json");
await writeFile(file, JSON.stringify(designs, null, 2) + "\n");
if (designs.length) execFileSync(process.execPath, [path.join(ROOT, "tools/dev/build_preview.mjs"), file, outDir], { stdio: "inherit" });
