// Pic's page object: his state, his everyday habits, and the operations that both the
// page's own buttons and the agent's website_* tools call (see site-actions.js).
//
// Operations return plain JSON. They refuse bad input with {ok: false, reason} and change
// nothing; they only throw on unexpected failures.
import { CoveWorld, PLACES, TRICKS, pacificHour } from "./world/world.js";
import { LOTS, INKS, SHAPES, LIMITS, checkDesign } from "./world/buildings.js";
import { Hud } from "./hud.js";

const STORE_KEY = "pic-cove-v1";
const FISH = ["herring", "sardine", "anchovy", "shiny_pebble"];
const MAX_JOURNAL = 60;
const MAX_OFFERINGS = 30;

/** World look. Amelie picked the risograph style and the spotted harbor seal. */
export const LOOK = { style: "paper", pic: "harbor" };

const ARRIVE_LINES = {
  beach: ["Sand between my flippers!", "Good galumphing sand.", "Arf! Back on the beach."],
  sunning_rock: ["My rock. Mine.", "Perfect sunning weather.", "Ahh, warm rock."],
  tide_pools: ["Hello, starfish!", "Something wiggled in there...", "Tide pool check!"],
  kelp_forest: ["Wheee, kelp!", "Swish swish.", "Kelp tickles."],
  pier: ["Any fish in the bucket?", "The pier creaks hello.", "Fishy smells..."],
  lighthouse: ["Time to write in my journal?", "Hi, lighthouse.", "Big stripy friend."],
  cypress_grove: ["Shady and quiet.", "The trees are whispering.", "Nice wind up here."],
  buoy_lookout: ["The buoys are glowing...", "What's out there?", "One day I'll swim through."],
};

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}
const clamp10 = (v) => Math.min(10, Math.max(0, v));
const round1 = (v) => Math.round(v * 10) / 10;

function defaultState() {
  return {
    version: 1,
    canon_updated_at: null,
    mood: { hunger: 4, curiosity: 6, energy: 7, contentment: 6 },
    likes: {},
    place: "beach",
    journal: [],
    offerings: [],
    buildings: [],
    saved_at: Date.now(),
  };
}

/** Pic's state and operations. One instance, kept in App.page. */
export class PicPage {
  constructor() {
    this.state = this.loadLocal() || defaultState();
    this.catchUpMood((Date.now() - (this.state.saved_at || Date.now())) / 1000);
    this.listeners = new Set();
    this.lastWander = null;
  }

  // ---------- Start-up ----------

  /** Create the 3D world and the HUD, then merge in the shared ("canon") state. */
  start() {
    const params = new URLSearchParams(location.search);
    const hour = params.has("hour") ? Number(params.get("hour")) : undefined;
    this.world = new CoveWorld(document.querySelector("#cove"), {
      style: params.get("style") || LOOK.style,
      pic: params.get("pic") || LOOK.pic,
      hour,
      onArrive: (id) => this.arrived(id),
      onIdle: () => this.wander(),
      onPlaceClick: (id) => this.goToPlace(id, "A visitor pointed there."),
      onFrame: (dt) => this.tick(dt),
    });
    this.world.placePicAt(this.state.place);
    for (const b of this.state.buildings) this.world.addBuilding(b, false);
    this.hud = new Hud(this);
    this.loadCanon();
    this.changed();
  }

  /** The shared state everyone starts from, committed to the repo by Pic's brain job. */
  async loadCanon() {
    try {
      const res = await fetch(new URL("../state/pic_state.json", import.meta.url), { cache: "no-cache" });
      if (!res.ok) return;
      const canon = await res.json();
      if (!canon.updated_at || canon.updated_at === this.state.canon_updated_at) return;
      const knownJournal = new Set(this.state.journal.map((j) => j.id));
      for (const j of canon.journal || []) if (!knownJournal.has(j.id)) this.state.journal.push({ ...j, by: "canon" });
      this.state.journal.sort((a, b) => a.at.localeCompare(b.at));
      const knownBuildings = new Set(this.state.buildings.map((b) => b.id));
      for (const b of canon.buildings || []) {
        if (knownBuildings.has(b.id) || this.state.buildings.length >= LIMITS.buildings) continue;
        const check = checkDesign(b.design);
        if (!check.ok || this.lotTaken(check.design.lot)) continue;
        const rec = { ...b, design: check.design, by: "canon" };
        this.state.buildings.push(rec);
        this.world.addBuilding(rec, false);
      }
      if (!this.state.canon_updated_at && canon.mood) this.state.mood = { ...this.state.mood, ...canon.mood };
      this.state.canon_updated_at = canon.updated_at;
      this.changed();
    } catch (error) {
      console.warn("Could not load Pic's shared state", error);
    }
  }

  // ---------- State ----------

  loadLocal() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? { ...defaultState(), ...JSON.parse(raw) } : null;
    } catch {
      return null;
    }
  }

  save() {
    this.state.saved_at = Date.now();
    this.state.place = this.world?.pic.placeId || this.state.place;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(this.state));
    } catch {
      // Private mode or full storage: Pic still works for this visit.
    }
  }

  changed() {
    this.save();
    for (const fn of this.listeners) fn();
  }

  onChange(fn) {
    this.listeners.add(fn);
  }

  /** Pic's mood drifts with time, even while nobody watches. */
  catchUpMood(seconds) {
    const m = this.state.mood;
    const mins = Math.min(seconds, 6 * 3600) / 60;
    m.hunger = clamp10(m.hunger + mins / 8);
    m.curiosity = clamp10(m.curiosity + mins / 10);
    m.energy = clamp10(m.energy + mins / 6);
  }

  tick(dt) {
    const m = this.state.mood;
    const mode = this.world.pic.mode;
    m.hunger = clamp10(m.hunger + dt / 480);
    m.curiosity = clamp10(m.curiosity + (mode === "idle" ? dt / 300 : 0));
    if (mode === "move") m.energy = clamp10(m.energy - dt / 150);
    if (mode === "nap") {
      m.energy = clamp10(m.energy + dt / 25);
      if (m.energy >= 9.5) {
        this.world.endTrick();
        this.world.say("*yawn* Good nap.");
        this.changed();
      }
    }
    m.contentment = clamp10(m.contentment + (5 - m.contentment) * dt / 900);
    this.tickSave = (this.tickSave || 0) + dt;
    if (this.tickSave > 5) {
      this.tickSave = 0;
      this.changed();
    }
  }

  // ---------- Everyday habits (no AI needed) ----------

  arrived(placeId) {
    const m = this.state.mood;
    m.curiosity = clamp10(m.curiosity - 1);
    this.state.likes[placeId] = round1((this.state.likes[placeId] || 0) + 0.2);
    if (this.pendingSay) {
      this.world.say(this.pendingSay);
      this.pendingSay = null;
    } else this.world.say(pick(ARRIVE_LINES[placeId] || ["Arf!"]));
    if (placeId === "sunning_rock" && m.energy < 5) setTimeout(() => this.world.pic.mode === "idle" && this.world.doTrick("nap"), 1500);
    this.changed();
  }

  /** Pic gets bored and picks something to do, from his mood and what he likes. */
  wander() {
    const m = this.state.mood;
    const here = this.world.pic.placeId;
    if (m.energy < 3) return this.goToPlace("sunning_rock", "Sleepy...", { quiet: true });
    if (m.hunger > 7.5 && here !== "pier") return this.goToPlace("pier", "Hungry. Bucket time?", { quiet: true });
    if (Math.random() < 0.25) {
      this.world.doTrick(pick(["spin", "wiggle", "clap"]));
      return;
    }
    const options = Object.keys(PLACES).filter((id) => id !== here && id !== this.lastWander);
    const weights = options.map((id) => 1 + Math.max(0, this.state.likes[id] || 0) * 0.3 + (m.curiosity > 6 && ["tide_pools", "kelp_forest", "buoy_lookout"].includes(id) ? 1.5 : 0));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    let choice = options[0];
    for (let i = 0; i < options.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        choice = options[i];
        break;
      }
    }
    this.lastWander = here;
    this.goToPlace(choice, null, { quiet: true });
  }

  // ---------- Operations (page buttons and agent tools) ----------

  /** A plain-JSON snapshot for the agent and the HUD. */
  getState() {
    const m = this.state.mood;
    const status = this.world ? this.world.status() : { doing: "waking up", place: this.state.place };
    const hour = this.world?.hour ?? pacificHour();
    const taken = new Map(this.state.buildings.map((b) => [b.design.lot, b]));
    const likes = Object.entries(this.state.likes).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
    return {
      now: {
        cove_time: new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date()),
        part_of_day: hour < 5 || hour >= 21 ? "night" : hour < 8 ? "early morning" : hour < 12 ? "morning" : hour < 17 ? "afternoon" : hour < 19.5 ? "golden hour" : "evening",
      },
      pic: {
        doing: status.doing,
        at: status.place,
        heading_to: status.heading_to || null,
        swimming: !!status.swimming,
        mood: { hunger: round1(m.hunger), curiosity: round1(m.curiosity), energy: round1(m.energy), contentment: round1(m.contentment) },
        favorite_things: likes,
      },
      places: Object.entries(PLACES).map(([id, p]) => ({ id, name: p.name, about: p.about })),
      tricks: TRICKS,
      fish_kinds: FISH,
      building: {
        lots: Object.entries(LOTS).map(([id, l]) => ({ id, name: l.name, floating: !!l.floating, building: taken.get(id)?.design.name || null })),
        shapes: SHAPES,
        inks: Object.keys(INKS),
        limits: LIMITS,
      },
      buildings: this.state.buildings.map((b) => ({ id: b.id, name: b.design.name, lot: b.design.lot, note: b.design.note, parts: b.design.parts.length, built: b.at })),
      recent_journal: this.state.journal.slice(-5).map((j) => ({ at: j.at, place: j.place, text: j.text, souvenir: j.souvenir || null })),
      recent_offerings: this.state.offerings.slice(-5).map((o) => ({ at: o.at, kind: o.kind, note: o.note || null })),
    };
  }

  goToPlace(place, reason, { quiet = false } = {}) {
    if (!PLACES[place]) return { ok: false, reason: `Unknown place "${place}". Use an id from places.` };
    if (this.world.pic.placeId === place && this.world.pic.mode !== "move") {
      if (reason) this.world.say(reason);
      return { ok: true, already_there: true, doing: this.world.status().doing };
    }
    this.world.goTo(place);
    if (reason) {
      if (quiet) this.pendingSay = reason;
      else this.world.say(reason);
    }
    this.changed();
    return { ok: true, doing: this.world.status().doing };
  }

  doTrick(trick, line) {
    if (!TRICKS.includes(trick)) return { ok: false, reason: `Unknown trick "${trick}". Use one of: ${TRICKS.join(", ")}.` };
    if (trick === "splash" && !this.world.status().swimming) return { ok: false, reason: "Pic can only splash in the water. Send him to the water first." };
    this.world.doTrick(trick);
    if (line) this.world.say(line);
    const m = this.state.mood;
    if (trick !== "nap") {
      m.energy = clamp10(m.energy - 0.3);
      m.contentment = clamp10(m.contentment + 0.3);
    }
    this.changed();
    return { ok: true, doing: this.world.status().doing };
  }

  /** A visitor tosses Pic a fish, optionally with a word or question attached. */
  feedFish(kind, note, by = "visitor") {
    if (!FISH.includes(kind)) return { ok: false, reason: `Unknown kind "${kind}". Use one of: ${FISH.join(", ")}.` };
    const clean = String(note || "").trim().slice(0, 120);
    this.world.feed();
    const m = this.state.mood;
    if (kind === "shiny_pebble") m.curiosity = clamp10(m.curiosity + 2);
    else m.hunger = clamp10(m.hunger - 3);
    m.contentment = clamp10(m.contentment + 1);
    this.state.offerings.push({ at: new Date().toISOString(), kind, note: clean, by });
    this.state.offerings = this.state.offerings.slice(-MAX_OFFERINGS);
    for (const word of clean.toLowerCase().match(/[a-z]{3,}/g) || []) {
      this.state.likes[word] = round1((this.state.likes[word] || 0) + 0.5);
    }
    this.world.say(kind === "shiny_pebble" ? "Ooh, shiny!" : pick(["Nom nom!", "Arf arf! Thank you!", "Fishy!"]));
    this.changed();
    return { ok: true, mood: this.getState().pic.mood };
  }

  writeJournal(text, souvenir, place) {
    const clean = String(text || "").trim();
    if (clean.length < 10) return { ok: false, reason: "A journal entry needs at least a sentence." };
    if (place && !PLACES[place]) return { ok: false, reason: `Unknown place "${place}".` };
    const entry = {
      id: `j-${Date.now().toString(36)}`,
      at: new Date().toISOString(),
      place: place || this.world.pic.placeId,
      text: clean.slice(0, 600),
      souvenir: String(souvenir || "").trim().slice(0, 30) || null,
      by: "pic",
    };
    this.state.journal.push(entry);
    this.state.journal = this.state.journal.slice(-MAX_JOURNAL);
    this.world.say("*scribble scribble*");
    this.changed();
    return { ok: true, entry };
  }

  lotTaken(lot) {
    return this.state.buildings.some((b) => b.design.lot === lot);
  }

  /** Pic builds something from his own design, on a free lot. */
  build(design) {
    const check = checkDesign(design);
    if (!check.ok) return check;
    const d = check.design;
    if (this.lotTaken(d.lot)) return { ok: false, reason: `The ${LOTS[d.lot].name} already has a building. Pick a free lot or take that building down first.` };
    if (this.state.buildings.length >= LIMITS.buildings) return { ok: false, reason: `The cove has room for ${LIMITS.buildings} buildings. Take one down first.` };
    const record = { id: `b-${Date.now().toString(36)}`, at: new Date().toISOString(), design: d, by: "pic" };
    this.state.buildings.push(record);
    const m = this.state.mood;
    m.energy = clamp10(m.energy - 1.5);
    m.contentment = clamp10(m.contentment + 2);
    m.curiosity = clamp10(m.curiosity - 1);
    this.world.goToLot(d.lot, () => {
      this.world.addBuilding(record, true);
      this.world.say(`Ta-da! ${d.name}!`, 6);
    });
    this.world.say("I have an idea...");
    this.changed();
    return { ok: true, building: { id: record.id, name: d.name, lot: d.lot, parts: d.parts.length }, note: "Pic is heading to the lot now and will build it when he gets there." };
  }

  removeBuilding(id) {
    const i = this.state.buildings.findIndex((b) => b.id === id);
    if (i < 0) return { ok: false, reason: `No building with id "${id}".` };
    const [gone] = this.state.buildings.splice(i, 1);
    this.world.removeBuilding(id);
    this.world.say(`Bye-bye, ${gone.design.name}.`);
    this.changed();
    return { ok: true, removed: gone.design.name };
  }
}

/** Holds the one page object, shared by the page, site-actions.js and site.js. */
export class App {
  static page = new PicPage();
}

if (typeof window !== "undefined" && document.querySelector("#cove")) {
  App.page.start();
}
