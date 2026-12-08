// Pic's name and cove codes. There are no accounts: a visitor names their Pic, and a
// "cove code" carries his state to another browser or device. The code is the state
// itself, compressed, so nothing is stored on a server.
//
// A pasted code is untrusted input. readCoveCode() rebuilds the state field by field,
// with the same limits the page uses, and drops anything it does not recognize.
import { PLACES } from "./world/world.js";
import { LIMITS, checkDesign } from "./world/buildings.js";
import { ISLANDS } from "./world/islands.js";
import { LIMITS as INTEREST_LIMITS, checkInterest, cleanSite, plain } from "./interests.js";
import { SKETCH, checkDrawing, checkStamp } from "./sketch.js";
import { cleanMissions } from "./missions.js";

export const CODE_PREFIX = "PIC1.";
export const NAME_MAX = 20;
/** Biggest code we will try to read, in characters. A full cove is far smaller. */
export const CODE_MAX = 200_000;
const FISH = ["herring", "sardine", "anchovy", "shiny_pebble"];
const MAX = { journal: 60, offerings: 30, trips: 40, likes: 80 };

/**
 * Check a name for Pic. Letters (any language), spaces, apostrophes and hyphens only, so
 * a name can't hold an email address, a phone number or a link.
 *
 * :param raw: What the visitor typed. Empty means "Pic" again.
 * :return: {ok: true, name} (name is null for the default) or {ok: false, reason}
 */
export function checkName(raw) {
  const name = String(raw ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!name) return { ok: true, name: null };
  if (name.length > NAME_MAX) return { ok: false, reason: `Keep the name to ${NAME_MAX} letters or fewer.` };
  if (!/^[\p{L}\p{M}][\p{L}\p{M} '\-]*$/u.test(name)) return { ok: false, reason: "Use letters, spaces, apostrophes or hyphens only." };
  return { ok: true, name };
}

const str = (v, max) => String(v ?? "").trim().slice(0, max);
const iso = (v) => {
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const num10 = (v, d) => (Number.isFinite(Number(v)) ? Math.min(10, Math.max(0, Number(v))) : d);
const id = (v, prefix) => (typeof v === "string" && /^[a-z]-[a-z0-9]{1,24}$/.test(v) && v.startsWith(prefix) ? v : null);
const by = (v) => (["pic", "canon", "visitor"].includes(v) ? v : "pic");
const list = (v) => (Array.isArray(v) ? v : []);

/**
 * Rebuild a cove state from untrusted data. Unknown fields are dropped; bad entries are
 * skipped; numbers are clamped; text is cut to the page's own limits.
 *
 * :param raw: The parsed object from a code.
 * :return: {ok: true, state, skipped} or {ok: false, reason}
 */
export function cleanState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "That code doesn't hold a cove." };
  let skipped = 0;
  const nameCheck = checkName(raw.name);
  const m = raw.mood && typeof raw.mood === "object" ? raw.mood : {};
  const likes = {};
  for (const [k, v] of Object.entries(raw.likes && typeof raw.likes === "object" ? raw.likes : {}).slice(0, MAX.likes)) {
    if (/^[a-z_]{2,30}$/.test(k) && Number.isFinite(Number(v))) likes[k] = Math.round(Math.min(50, Math.max(-50, Number(v))) * 10) / 10;
  }

  const journal = [];
  for (const j of list(raw.journal).slice(-MAX.journal)) {
    const at = iso(j?.at);
    const text = str(j?.text, 600);
    const place = PLACES[j?.place] ? j.place : null;
    if (!at || text.length < 10 || !place) { skipped++; continue; }
    const e = { id: id(j.id, "j") || `j-${journal.length}${Date.now().toString(36)}`, at, place, text, souvenir: str(j.souvenir, 30) || null, by: by(j.by) };
    if (ISLANDS[j.island]) e.island = j.island;
    journal.push(e);
  }

  const buildings = [];
  const lots = new Set();
  for (const b of list(raw.buildings)) {
    const check = checkDesign(b?.design);
    if (!check.ok || lots.has(check.design.lot) || buildings.length >= LIMITS.buildings) { skipped++; continue; }
    lots.add(check.design.lot);
    buildings.push({ id: id(b.id, "b") || `b-${buildings.length}${Date.now().toString(36)}`, at: iso(b.at) || new Date().toISOString(), design: check.design, by: by(b.by) });
  }

  const trips = [];
  for (const t of list(raw.trips).slice(-MAX.trips)) {
    const at = iso(t?.at);
    if (!at || !ISLANDS[t?.island]) { skipped++; continue; }
    trips.push({ id: id(t.id, "t") || `t-${trips.length}${Date.now().toString(36)}`, at, island: t.island, souvenir: str(t.souvenir, 30) || null, story: str(t.story, 400) || null, by: by(t.by) });
  }

  // Offerings keep only what was tossed and when. The notes visitors attached stay behind.
  const offerings = [];
  for (const o of list(raw.offerings).slice(-MAX.offerings)) {
    const at = iso(o?.at);
    if (!at || !FISH.includes(o?.kind)) { skipped++; continue; }
    offerings.push({ at, kind: o.kind, note: "", by: o.by === "pic" ? "pic" : "visitor" });
  }

  // Interests, stamps and drawings go through the same checks the page and brain job use.
  const interests = [];
  for (const i of list(raw.interests).slice(-(INTEREST_LIMITS.active + INTEREST_LIMITS.past) * 2)) {
    const c = checkInterest(i);
    if (!c || interests.some((x) => x.id === c.id)) { skipped++; continue; }
    interests.push({ ...c, by: by(i.by) });
  }

  const stamps = [];
  for (const st of list(raw.stamps).slice(-SKETCH.stamps)) {
    const c = checkStamp(st);
    if (!c.ok || stamps.some((x) => x.name === c.stamp.name)) { skipped++; continue; }
    stamps.push({ ...c.stamp, at: iso(st.at) || new Date().toISOString(), by: by(st.by) });
  }

  const drawings = [];
  for (const d of list(raw.drawings).slice(-SKETCH.drawings)) {
    const c = checkDrawing(d, stamps);
    const at = iso(d?.at);
    if (!c.ok || !at) { skipped++; continue; }
    drawings.push({ id: id(d.id, "d") || `d-${drawings.length}${Date.now().toString(36)}`, at, ...c.drawing, by: by(d.by) });
  }
  const drawingIds = new Set(drawings.map((d) => d.id));
  const sold = [...new Set(list(raw.sold).filter((x) => drawingIds.has(x)))];

  const explored = [];
  for (const e of list(raw.explored).slice(-INTEREST_LIMITS.explored)) {
    const site = cleanSite(e);
    if (!site) { skipped++; continue; }
    const rec = { ...site, at: iso(e.at) || new Date().toISOString(), ok: e.ok !== false };
    const sparked = plain(e.sparked, INTEREST_LIMITS.topicLength);
    if (sparked) rec.sparked = sparked;
    explored.push(rec);
  }

  return {
    ok: true,
    skipped,
    state: {
      version: 1,
      name: nameCheck.ok ? nameCheck.name : null,
      canon_updated_at: iso(raw.canon_updated_at) ? raw.canon_updated_at : null,
      mood: { hunger: num10(m.hunger, 4), curiosity: num10(m.curiosity, 6), energy: num10(m.energy, 7), contentment: num10(m.contentment, 6) },
      likes,
      place: PLACES[raw.place] ? raw.place : "beach",
      journal: journal.sort((a, b) => a.at.localeCompare(b.at)),
      offerings,
      buildings,
      trips: trips.sort((a, b) => a.at.localeCompare(b.at)),
      trip: null,
      interests,
      drawings: drawings.sort((a, b) => a.at.localeCompare(b.at)),
      stamps,
      sold,
      explored,
      missions: cleanMissions(raw.missions),
      saved_at: Date.now(),
    },
  };
}

const toB64url = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (text) => {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/** Run bytes through a (de)compression stream, giving up past `limit` bytes of output. */
async function pipe(bytes, stream, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/**
 * Turn a cove state into a cove code: "PIC1." + base64url(deflate(JSON)).
 * The code is cleaned first, so it never carries notes visitors attached to fish.
 */
export async function makeCoveCode(state) {
  const { state: clean } = cleanState(state);
  delete clean.saved_at;
  const json = new TextEncoder().encode(JSON.stringify(clean));
  return CODE_PREFIX + toB64url(await pipe(json, new CompressionStream("deflate-raw")));
}

/**
 * Read a cove code (or a downloaded cove file's text).
 *
 * :return: {ok: true, state, skipped} or {ok: false, reason}
 */
export async function readCoveCode(text) {
  const code = String(text ?? "").replace(/\s+/g, "");
  if (!code) return { ok: false, reason: "Paste a cove code first." };
  if (code.length > CODE_MAX) return { ok: false, reason: "That code is too long to be a cove code." };
  if (!code.startsWith(CODE_PREFIX)) return { ok: false, reason: `A cove code starts with ${CODE_PREFIX}` };
  let raw;
  try {
    const bytes = await pipe(fromB64url(code.slice(CODE_PREFIX.length)), new DecompressionStream("deflate-raw"), 2_000_000);
    if (!bytes) return { ok: false, reason: "That code is too big to be a cove." };
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return { ok: false, reason: "That code is damaged or incomplete. Check that you copied all of it." };
  }
  return cleanState(raw);
}
