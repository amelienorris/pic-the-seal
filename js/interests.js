// Pic's special interests: things he gets really into, the way a pet suddenly falls for
// trains. An interest starts from a spark (something he stumbles on, a word a visitor
// gives him, an island trip, or an agentic site he finds while exploring), deepens as he
// learns, draws and builds around it, and fades into a "past phase" when he stops caring.
//
// Everything here is plain data and pure functions, so the page, the brain job and the
// tests share one set of rules. Nothing here touches the DOM or the 3D world.

/** How deep an interest goes, by points. Each stage unlocks something new. */
export const STAGES = [
  { id: "noticed", name: "just noticed", min: 0, next: "Find out more. Look around the cove, or ask an island keeper about it on a trip, and save what you learn with website_note_interest." },
  { id: "learning", name: "reading up", min: 3, next: "Try drawing it in your sketchbook with website_draw. Keep noting what you learn." },
  { id: "making", name: "making things", min: 6, next: "You know enough to make your own drawing tool: save a stamp with website_make_stamp, then use it in drawings. Or build something about it with website_build (pass interest)." },
  { id: "superfan", name: "superfan", min: 10, next: "Share it. Hang your best drawing in your gallery with a price in fish (website_draw with price), or build a shop, museum or club about it." },
  { id: "expert", name: "lifelong love", min: 18, next: "This one is part of who you are now. Keep making things about it, and teach visitors what you know." },
];

export const LIMITS = {
  active: 3, // interests Pic cares about at once
  past: 12, // faded interests he still remembers
  notes: 12, // notes kept per interest
  noteLength: 160,
  topicLength: 40,
  sparkLength: 140,
  fadeDays: 5, // untouched this long, an interest below "superfan" fades
  explored: 30, // agentic sites remembered from exploring
};

/** Points for each way Pic spends time on an interest. */
export const POINTS = { note: 1, journal: 1, visitor: 1, trip: 1, draw: 2, stamp: 2, build: 2 };

/**
 * Things Pic can stumble on by himself. Deliberately not all ocean things: a seal can
 * fall for trains too. Each has the place it happens and what he finds there.
 */
export const SPARKS = [
  { topic: "trains", place: "pier", found: "a toy train wheel wedged between the pier boards" },
  { topic: "foghorns", place: "lighthouse", found: "the lighthouse foghorn booming through the mist" },
  { topic: "sea glass", place: "beach", found: "a frosted green piece of sea glass in the sand" },
  { topic: "clouds", place: "sunning_rock", found: "a cloud shaped exactly like a herring" },
  { topic: "knots", place: "pier", found: "a tangle of old rope tied in a knot he couldn't undo" },
  { topic: "old maps", place: "lighthouse", found: "a soggy old map pinned inside the lighthouse door" },
  { topic: "bioluminescence", place: "kelp_forest", found: "tiny blue sparkles in the water when he flicked a flipper" },
  { topic: "pinecones", place: "cypress_grove", found: "a perfectly round pinecone under the cypress trees" },
  { topic: "kites", place: "beach", found: "a red kite string tangled on the beach" },
  { topic: "hermit crabs", place: "tide_pools", found: "a hermit crab trying on a new shell" },
  { topic: "weather", place: "buoy_lookout", found: "a storm rolling in far out at sea" },
  { topic: "music", place: "cypress_grove", found: "the wind playing the cypress branches like a flute" },
  { topic: "boats", place: "buoy_lookout", found: "a little sailboat tacking past the buoys" },
  { topic: "fossils", place: "tide_pools", found: "a rock with a tiny spiral shell pressed into it" },
  { topic: "baking", place: "pier", found: "the smell of fresh bread drifting down the pier" },
  { topic: "constellations", place: "sunning_rock", found: "three bright stars in a row over his rock" },
];

const round1 = (v) => Math.round(v * 10) / 10;
const DAY = 24 * 3600 * 1000;

/** The stage of an interest with these points. */
export function stageOf(points) {
  let stage = STAGES[0];
  for (const s of STAGES) if ((Number(points) || 0) >= s.min) stage = s;
  return stage;
}

/** Index of a stage id, so code can say "at least making things". */
export function stageRank(id) {
  return STAGES.findIndex((s) => s.id === id);
}

/** Single-line text of at most n characters, with control characters removed. */
export function plain(text, n) {
  return String(text ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
}

/**
 * Check a topic. Topics are short names for things ("trains", "sea glass"), never
 * sentences or links, because they show for everyone and steer Pic's free time.
 *
 * :return: {ok: true, topic} or {ok: false, reason}
 */
export function cleanTopic(topic) {
  const t = plain(topic, 80).toLowerCase();
  if (t.length < 2) return { ok: false, reason: "Name the interest in a word or two, like \"trains\" or \"sea glass\"." };
  if (t.length > LIMITS.topicLength) return { ok: false, reason: `Keep the interest's name under ${LIMITS.topicLength} characters, a word or two.` };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '&-]*$/u.test(t)) return { ok: false, reason: "Use only letters, numbers and spaces in the interest's name." };
  if (t.split(" ").length > 5) return { ok: false, reason: "That's a sentence. Name the interest in a word or two." };
  return { ok: true, topic: t };
}

/** The id for a topic: the same topic always maps to the same interest. */
export function interestId(topic) {
  return `i-${topic.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40)}`;
}

/** Find an interest by id or topic, active or past. */
export function findInterest(list, key) {
  if (!key) return null;
  const k = String(key).toLowerCase().trim();
  return (list || []).find((i) => i.id === k || i.topic === k || i.id === interestId(k)) || null;
}

/**
 * Start (or rekindle) an interest. Pure: returns a new list and what happened.
 *
 * :param list: The current interests (active and past).
 * :param input: {topic, spark: {kind, text, site?: {name, url}}}
 * :param now: ISO time.
 * :return: {ok, interests, interest, rekindled, faded} or {ok: false, reason}
 */
export function startInterest(list, input, now) {
  const checked = cleanTopic(input?.topic);
  if (!checked.ok) return checked;
  const kinds = ["random", "visitor", "island", "site", "pic"];
  const kind = kinds.includes(input?.spark?.kind) ? input.spark.kind : "pic";
  const spark = { kind, text: plain(input?.spark?.text, LIMITS.sparkLength) || null };
  const site = cleanSite(input?.spark?.site);
  if (site) spark.site = site;
  const next = (list || []).map((i) => ({ ...i }));
  let interest = findInterest(next, checked.topic);
  let rekindled = false;
  if (interest) {
    if (interest.status === "active") return { ok: false, reason: `Pic is already into ${interest.topic}. Deepen it with website_note_interest instead.` };
    interest.status = "active";
    interest.touched_at = now;
    delete interest.faded_at;
    rekindled = true;
  } else {
    interest = { id: interestId(checked.topic), topic: checked.topic, spark, started_at: now, touched_at: now, points: 1, status: "active", notes: [] };
    next.push(interest);
  }
  // Room for only a few at once: the one he's thought about least fades.
  const faded = [];
  const active = next.filter((i) => i.status === "active" && i !== interest).sort((a, b) => a.touched_at.localeCompare(b.touched_at));
  while (active.length >= LIMITS.active) {
    const old = active.shift();
    old.status = "past";
    old.faded_at = now;
    faded.push(old.topic);
  }
  return { ok: true, interests: trimPast(next), interest, rekindled, faded };
}

/**
 * Spend time on an interest: add points, and maybe a note. Returns the new list and
 * whether Pic reached a new stage.
 */
export function deepenInterest(list, key, { points = POINTS.note, note = null, now }) {
  const next = (list || []).map((i) => ({ ...i, notes: [...(i.notes || [])] }));
  const interest = findInterest(next, key);
  if (!interest) return { ok: false, reason: `Pic isn't into "${key}". Use an interest id from interests.active, or start one with website_new_interest.` };
  const before = stageOf(interest.points);
  if (interest.status !== "active") {
    interest.status = "active";
    delete interest.faded_at;
  }
  interest.points = round1(Math.min(99, (interest.points || 0) + points));
  interest.touched_at = now;
  const text = plain(note, LIMITS.noteLength);
  if (text) interest.notes = [...interest.notes, { at: now, text }].slice(-LIMITS.notes);
  const after = stageOf(interest.points);
  // Rekindling a past interest can push the active list over its limit.
  const active = next.filter((i) => i.status === "active" && i !== interest).sort((a, b) => a.touched_at.localeCompare(b.touched_at));
  while (active.length >= LIMITS.active) {
    const old = active.shift();
    old.status = "past";
    old.faded_at = now;
  }
  return { ok: true, interests: trimPast(next), interest, stage: after, leveled_up: after.id !== before.id ? after : null };
}

/**
 * Interests left alone fade. Superfans and lifelong loves stay. Pure.
 *
 * :return: {interests, faded: [topics]}
 */
export function settleInterests(list, now) {
  const t = Date.parse(now);
  const faded = [];
  const next = (list || []).map((i) => {
    if (i.status !== "active") return i;
    const idle = t - Date.parse(i.touched_at || i.started_at || now);
    if (idle > LIMITS.fadeDays * DAY && stageRank(stageOf(i.points).id) < stageRank("superfan")) {
      faded.push(i.topic);
      return { ...i, status: "past", faded_at: now };
    }
    return i;
  });
  return { interests: trimPast(next), faded };
}

function trimPast(list) {
  const past = list.filter((i) => i.status !== "active").sort((a, b) => (b.faded_at || "").localeCompare(a.faded_at || ""));
  const keep = new Set(past.slice(0, LIMITS.past));
  return list.filter((i) => i.status === "active" || keep.has(i));
}

/** Active interests, the one he touched most recently first. */
export function activeInterests(list) {
  return (list || []).filter((i) => i.status === "active").sort((a, b) => b.touched_at.localeCompare(a.touched_at));
}

/** Does this text mention the topic? Used for visitor words and trip stories. */
export function mentions(text, topic) {
  const words = String(text || "").toLowerCase();
  const t = String(topic || "").toLowerCase();
  if (!t) return false;
  if (words.includes(t)) return true;
  // "train" counts for "trains".
  const stem = t.replace(/(es|s)$/, "");
  return stem.length >= 4 && words.includes(stem);
}

/** A site Pic found: name and https address only, from the community list. */
export function cleanSite(site) {
  if (!site || typeof site !== "object") return null;
  const name = plain(site.name, 60);
  let url = null;
  try {
    const u = new URL(String(site.url || ""));
    if (u.protocol === "https:" || ["localhost", "127.0.0.1"].includes(u.hostname)) url = u.href;
  } catch {}
  return name && url ? { name, url } : null;
}

/**
 * A clean copy of an interest for the shared story, or null if it isn't valid.
 * The brain job runs every interest through this before committing it.
 */
export function checkInterest(i) {
  if (!i || typeof i !== "object") return null;
  const topic = cleanTopic(i.topic);
  if (!topic.ok) return null;
  const iso = (v) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
  const started = iso(i.started_at);
  if (!started) return null;
  const spark = { kind: ["random", "visitor", "island", "site", "pic"].includes(i.spark?.kind) ? i.spark.kind : "pic", text: plain(i.spark?.text, LIMITS.sparkLength) || null };
  const site = cleanSite(i.spark?.site);
  if (site) spark.site = site;
  // A visitor's own words never reach the shared story: only the topic stays.
  if (spark.kind === "visitor") spark.text = "a word a visitor tossed him";
  const out = {
    id: interestId(topic.topic),
    topic: topic.topic,
    spark,
    started_at: started,
    touched_at: iso(i.touched_at) || started,
    points: round1(Math.min(99, Math.max(0, Number(i.points) || 0))),
    status: i.status === "past" ? "past" : "active",
    notes: (Array.isArray(i.notes) ? i.notes : []).map((n) => ({ at: iso(n?.at), text: plain(n?.text, LIMITS.noteLength) })).filter((n) => n.at && n.text).slice(-LIMITS.notes),
  };
  if (out.status === "past") out.faded_at = iso(i.faded_at) || out.touched_at;
  return out;
}

/** What the agent sees about Pic's interests in website_get_cove_state. */
export function interestsForAgent(list) {
  const active = activeInterests(list).map((i) => {
    const stage = stageOf(i.points);
    return {
      id: i.id,
      topic: i.topic,
      stage: stage.name,
      points: i.points,
      how_it_started: i.spark?.site ? `${i.spark.text || "an agentic site"} (${i.spark.site.name})` : i.spark?.text || null,
      since: i.started_at,
      what_you_know: (i.notes || []).slice(-3).map((n) => n.text),
      next_step: stage.next,
    };
  });
  const past = (list || []).filter((i) => i.status !== "active").map((i) => i.topic);
  return { active, past_phases: past, room_for_more: active.length < LIMITS.active };
}
