// Pic's page object: his state, his everyday habits, and the operations that both the
// page's own buttons and the agent's website_* tools call (see site-actions.js).
//
// Operations return plain JSON. They refuse bad input with {ok: false, reason} and change
// nothing; they only throw on unexpected failures.
import { CoveWorld, PLACES, TRICKS, pacificHour } from "./world/world.js";
import { LOTS, INKS, SHAPES, LIMITS, checkDesign } from "./world/buildings.js";
import { Hud } from "./hud.js";
import { Mind } from "./mind.js";
import { Atlas } from "./atlas.js";
import { ISLANDS } from "./world/islands.js";
import { checkName, cleanState } from "./cove-code.js";

const STORE_KEY = "pic-cove-v1";
const FISH = ["herring", "sardine", "anchovy", "shiny_pebble"];
const MAX_JOURNAL = 60;
const MAX_OFFERINGS = 30;
const MAX_TRIPS = 40;
/** A trip that takes longer than this ends on its own (the island never answered). */
const TRIP_TIMEOUT_MS = 3 * 60 * 1000;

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
    /** The name this visitor gave Pic, or null for "Pic". */
    name: null,
    canon_updated_at: null,
    mood: { hunger: 4, curiosity: 6, energy: 7, contentment: 6 },
    likes: {},
    place: "beach",
    journal: [],
    offerings: [],
    buildings: [],
    trips: [],
    trip: null,
    saved_at: Date.now(),
  };
}

/** Pic's state and operations. One instance, kept in App.page. */
export class PicPage {
  constructor() {
    this.state = this.loadLocal() || defaultState();
    // A trip never survives a reload: Pic is back at the lookout.
    if (this.state.trip) {
      this.state.trip = null;
      this.state.place = "buoy_lookout";
    }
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
    const mindPanel = document.querySelector("#mind");
    if (mindPanel) this.mind = new Mind(this, mindPanel, this.islandTools?.() || new Map());
    if (this.pendingTrace) this.attachBrain(this.pendingTrace);
    this.atlas = new Atlas(this);
    this.loadCanon();
    this.changed();
  }

  /** The shared state everyone starts from, committed to the repo by Pic's brain job. */
  async loadCanon() {
    try {
      const res = await fetch(new URL("../state/pic_state.json", import.meta.url), { cache: "no-cache" });
      if (!res.ok) return;
      const canon = await res.json();
      if (canon.last_run) this.mind?.showLastRun(canon.last_run);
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
      // A building the brain job took down leaves every visitor's cove too.
      if (Array.isArray(canon.buildings)) {
        const canonIds = new Set(canon.buildings.map((b) => b.id));
        for (const b of [...this.state.buildings]) {
          if (b.by === "canon" && !canonIds.has(b.id)) {
            this.state.buildings.splice(this.state.buildings.indexOf(b), 1);
            this.world.removeBuilding(b.id);
          }
        }
      }
      const knownTrips = new Set(this.state.trips.map((t) => t.id));
      for (const t of canon.trips || []) if (!knownTrips.has(t.id) && ISLANDS[t.island]) this.state.trips.push({ ...t, by: "canon" });
      this.state.trips.sort((a, b) => a.at.localeCompare(b.at));
      this.state.trips = this.state.trips.slice(-MAX_TRIPS);
      if (!this.state.canon_updated_at && canon.mood) this.state.mood = { ...this.state.mood, ...canon.mood };
      this.state.canon_updated_at = canon.updated_at;
      this.changed();
    } catch (error) {
      console.warn("Could not load Pic's shared state", error);
    }
  }

  /** site.js calls this once the agent runtime is up, so "How Pic thinks" can follow it. */
  attachBrain(trace) {
    if (!this.mind) {
      this.pendingTrace = trace;
      return;
    }
    this.pendingTrace = null;
    this.mind.attach(trace);
  }

  /** Island partner tools by name, for "How Pic thinks". */
  islandTools() {
    return new Map(Object.values(ISLANDS).map((i) => [i.tool, { name: i.name, id: i.id }]));
  }

  /** Ring the portal buoy of an island. */
  markIsland(id) {
    const island = ISLANDS[id];
    if (!island || !this.world) return;
    const at = this.world.buoyPosition(island.buoy);
    this.world.markTarget(at.x, at.z, island.ink);
  }

  /** What this visitor calls Pic. */
  get name() {
    return this.state.name || "Pic";
  }

  /** {ok: false, reason} while Pic is away on a trip, else null. */
  awayRefusal() {
    if (!this.state.trip) return null;
    return { ok: false, reason: `Pic is away visiting ${ISLANDS[this.state.trip.island]?.name || "a neighbor island"}. Wait until he comes home.` };
  }

  /** Log a habit for "How Pic thinks". */
  instinct(text) {
    this.mind?.instinct(text);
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
    if (this.state.trip && Date.now() - this.state.trip.started > TRIP_TIMEOUT_MS) {
      this.instinct("The trip took too long, so Pic swam home on his own.");
      this.comeHome(this.state.trip.island, null, null);
    }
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
    if (m.energy < 3) {
      this.instinct(`Energy is low (${round1(m.energy)}/10), so he heads for the sunning rock to nap.`);
      return this.goToPlace("sunning_rock", "Sleepy...", { quiet: true });
    }
    if (m.hunger > 7.5 && here !== "pier") {
      this.instinct(`Hunger is high (${round1(m.hunger)}/10), so he checks the fish bucket on the pier.`);
      return this.goToPlace("pier", "Hungry. Bucket time?", { quiet: true });
    }
    if (Math.random() < 0.25) {
      const trick = pick(["spin", "wiggle", "clap"]);
      this.instinct(`Got bored and did a ${trick}, just for fun.`);
      this.world.doTrick(trick);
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
    const why = m.curiosity > 6 && ["tide_pools", "kelp_forest", "buoy_lookout"].includes(choice)
      ? `curiosity is high (${round1(m.curiosity)}/10) and it's a place to explore`
      : (this.state.likes[choice] || 0) > 1 ? "it's one of his favorite spots" : "he felt like a change of scenery";
    this.instinct(`Wandered to the ${PLACES[choice].name.toLowerCase()}: ${why}.`);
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
        name: this.name,
        ...(this.state.name ? { name_note: `This visitor named you ${this.state.name}. Answer to it happily; you are still a harbor seal.` } : {}),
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
      islands: Object.values(ISLANDS).map((i) => ({
        id: i.id, name: i.name, keeper: i.keeper, about: i.about, souvenirs: i.souvenir_kind, tool: i.tool, link: i.page,
        visits: this.state.trips.filter((t) => t.island === i.id && t.souvenir).length,
      })),
      trip: this.state.trip ? { island: this.state.trip.island, since: new Date(this.state.trip.started).toISOString() } : null,
      recent_trips: this.state.trips.slice(-5).map((t) => ({ at: t.at, island: t.island, souvenir: t.souvenir, story: t.story })),
      recent_offerings: this.state.offerings.slice(-5).map((o) => ({ at: o.at, kind: o.kind, note: o.note || null })),
    };
  }

  goToPlace(place, reason, { quiet = false } = {}) {
    if (!PLACES[place]) return { ok: false, reason: `Unknown place "${place}". Use an id from places.` };
    const away = this.awayRefusal();
    if (away) return away;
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
    const away = this.awayRefusal();
    if (away) return away;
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
    const away = this.awayRefusal();
    if (away) return away;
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
    const away = this.awayRefusal();
    if (away) return away;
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

  /** Start a trip to a neighbor island: Pic swims to its portal buoy and dives through. */
  setSail(island) {
    const info = ISLANDS[island];
    if (!info) return { ok: false, reason: `Unknown island "${island}". Use an id from islands: ${Object.keys(ISLANDS).join(", ")}.` };
    if (this.state.trip) return { ok: false, reason: `Pic is already on a trip to ${ISLANDS[this.state.trip.island].name}. Call website_come_home first.` };
    if (this.state.mood.energy < 2) return { ok: false, reason: "Pic is far too sleepy to swim that far. Let him nap first." };
    this.state.trip = { island, started: Date.now() };
    this.markIsland(island);
    this.world.sailTo(info.buoy, info.name, () => this.changed());
    this.world.lookOutToSea();
    this.world.say(pick([`Off to ${info.name}!`, "Adventure time!", `${info.keeper.split(" ")[0]}, here I come!`]));
    this.changed();
    return {
      ok: true,
      island: { id: island, name: info.name, keeper: info.keeper },
      next: `Pic is swimming out to the portal buoy. Now ask ${info.tool} one short question, then call website_come_home with the souvenir.`,
    };
  }

  /**
   * End a trip: Pic surfaces at the portal buoy with his souvenir and swims to the lookout.
   * A story becomes a journal entry; with no souvenir the trip counts as a visit that
   * did not happen.
   */
  comeHome(island, souvenir, story) {
    const info = ISLANDS[island];
    if (!info) return { ok: false, reason: `Unknown island "${island}".` };
    if (!this.state.trip || this.state.trip.island !== island) {
      return { ok: false, reason: this.state.trip ? `Pic is on a trip to ${ISLANDS[this.state.trip.island].name}, not ${info.name}.` : "Pic is not on a trip. Call website_set_sail first." };
    }
    const gift = String(souvenir || "").replace(/^["']|["']$/g, "").trim().slice(0, 30) || null;
    const tale = String(story || "").trim().slice(0, 400) || null;
    const trip = { id: `t-${Date.now().toString(36)}`, at: new Date().toISOString(), island, souvenir: gift, story: tale };
    this.state.trips.push(trip);
    this.state.trips = this.state.trips.slice(-MAX_TRIPS);
    this.state.trip = null;
    const m = this.state.mood;
    m.energy = clamp10(m.energy - 1);
    if (gift) {
      m.curiosity = clamp10(m.curiosity - 3);
      m.contentment = clamp10(m.contentment + 2);
    }
    let entry = null;
    if (tale && tale.length >= 10) {
      entry = { id: `j-${Date.now().toString(36)}`, at: trip.at, place: "buoy_lookout", text: tale, souvenir: gift, island, by: "pic" };
      this.state.journal.push(entry);
      this.state.journal = this.state.journal.slice(-MAX_JOURNAL);
    }
    this.world.surface(info.buoy);
    setTimeout(() => this.world.lookAtCove(), 2500);
    this.pendingSay = gift ? `Back from ${info.name}! I got ${gift}!` : `Back from ${info.name}... empty-flippered.`;
    this.changed();
    return { ok: true, trip: { island: info.name, souvenir: gift }, journal_entry: !!entry };
  }

  /** Name Pic (an empty name means "Pic" again). Visitor-only: not an agent tool. */
  setName(raw) {
    const check = checkName(raw);
    if (!check.ok) return check;
    this.state.name = check.name;
    this.world?.say(check.name ? `${check.name}? I love it!` : "Pic again. Arf!");
    this.changed();
    return { ok: true, name: this.name };
  }

  /**
   * Replace this browser's cove with one from a cove code. The caller reloads the page
   * afterward, so the 3D world is rebuilt from the new state.
   */
  replaceState(raw) {
    const clean = cleanState(raw);
    if (!clean.ok) return clean;
    this.state = clean.state;
    this.save();
    return { ok: true };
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
