// Renders building designs in the real cove and saves one picture per design, so a change
// to the build shapes or pieces can be checked by eye.
//
//   node tools/dev/build_preview.mjs designs.json out-folder [--size 900x700]
//
// designs.json is a list of {label, design}, where design is what website_build takes.
// Each design is checked with the page's own checkDesign first; a refused one is reported
// and skipped. Needs Playwright (the brain job uses it too).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORT = 8190;
const [designsFile, outDir, ...rest] = process.argv.slice(2);
if (!designsFile || !outDir) {
  console.error("Usage: node tools/dev/build_preview.mjs designs.json out-folder [--size 900x700]");
  process.exit(2);
}
const sizeArg = rest[rest.indexOf("--size") + 1];
const [W, H] = (rest.includes("--size") ? sizeArg : "900x700").split("x").map(Number);

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = await import("playwright")); }

const designs = JSON.parse(await readFile(designsFile, "utf8"));
await mkdir(outDir, { recursive: true });
const server = spawn(process.execPath, [path.join(ROOT, "tools/dev/serve_dev.mjs")], {
  env: { ...process.env, PIC_PORT: String(PORT), ISLAND_PORT: String(PORT + 1) }, stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(`http://localhost:${PORT}/?hour=11`, { waitUntil: "load" });
  await page.waitForFunction(async () => { const { App } = await import("/js/app.js"); return !!App.page?.world?.buildingGroup; }, null, { timeout: 30000 });
  // Hide the page's panels so only the cove shows.
  await page.addStyleTag({ content: "body > *:not(#cove) { visibility: hidden !important; }" });
  for (const [i, { label, design }] of designs.entries()) {
    const res = await page.evaluate(async (design) => {
      const { App } = await import("/js/app.js");
      const { checkDesign, LOTS, lotY } = await import("/js/world/buildings.js");
      const THREE = await import("three");
      const check = checkDesign(design);
      if (!check.ok) return check;
      const w = App.page.world;
      for (const id of [...w.buildingMeshes.keys()]) w.removeBuilding(id);
      const lot = LOTS[check.design.lot];
      w.addBuilding({ id: "preview", design: check.design }, false);
      // Move Pic out of the shot and look at the building from the cove side.
      w.pic.mode = "idle";
      w.pic.pos?.set?.(lot.x + 30, 0, lot.z + 30);
      w.follow = false;
      w.camGlide = null;
      const g = w.buildingMeshes.get("preview");
      const box = new THREE.Box3().setFromObject(g);
      const c = box.getCenter(new THREE.Vector3());
      const r = Math.max(2.5, box.getSize(new THREE.Vector3()).length() / 2);
      const face = g.rotation.y;
      const dir = new THREE.Vector3(Math.sin(face) * 0.85 + Math.cos(face) * 0.5, 0.45, Math.cos(face) * 0.85 - Math.sin(face) * 0.5).normalize();
      w.camera.position.copy(c).addScaledVector(dir, r * 2.6);
      w.controls.target.copy(c);
      w.controls.update();
      return { ok: true, parts: check.design.parts.length, y: lotY(check.design.lot) };
    }, design);
    if (!res.ok) { console.log(`${label}: refused (${res.reason})`); continue; }
    await page.waitForTimeout(700);
    const file = path.join(outDir, `${String(i + 1).padStart(2, "0")}-${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`);
    await page.locator("#cove").screenshot({ path: file });
    console.log(`${label}: ${res.parts} parts -> ${file}`);
  }
} finally {
  await browser.close();
  server.kill();
}
