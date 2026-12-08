// Missions: five two-minute activities for people meeting an AI agent for the first time.
// Each one teaches one idea about the agentic web and ends with a stamp:
//
//   1. Ask him to build      agents act through the tools a site gives them
//   2. Ask for a pizza       an agent can only do what its tools allow, and should say so
//   3. Take an island trip   consent before an agent contacts another website
//   4. Chart a site          agent sites publish a public card that anyone can check
//   5. Free time             autonomy, and a team of agents, that you can watch
//
// Progress is a list of {id, at} in Pic's state, so it stays in this browser and travels
// in the cove code. Nothing about the visitor is recorded: only which missions are done.
//
// MissionTracker is plain logic (no DOM), fed with the runtime's trace events and a few
// page events, so it can be tested in Node. Missions is the page's UI around it.

/** One stamp each. `ink` is one of the cove's inks; `icon` is an SVG path on a 24 by 24 grid. */
export const MISSIONS = [
  {
    id: "build",
    title: "Ask him to build",
    stamp: "Builder",
    ink: "#ef5b77",
    icon: "M4 20V10l8-6 8 6v10zM9.5 20v-6h5v6",
    learn: "Agents act through tools",
    task: "Open Talk to Pic and ask him to build something. Then open How Pic thinks and find the step where he builds.",
    prompt: "Can you build a tiny house for the crabs?",
    lesson: "Pic didn't draw anything himself. He called a tool named website_build with a design, and the website checked the design and built it. On the agentic web, a site gives its agent a short list of tools, and the agent can only act through them.",
  },
  {
    id: "limits",
    title: "Ask for a pizza",
    stamp: "Limits",
    ink: "#f6c35b",
    icon: "M12 3 3.5 20.5h17zM9 12.5h.01M14 15.5h.01M11 17h.01",
    learn: "Agents have limits",
    task: "Ask Pic to order you a pizza. Can he? Watch How Pic thinks for which tools he reaches for.",
    prompt: "Can you order me a pizza?",
    lesson: "Pic has no tool for ordering food, paying, or finding out where you live, so he can't, however nicely you ask. A good agent tells you plainly what it can't do instead of pretending. Its tools are its limits.",
  },
  {
    id: "consent",
    title: "Take an island trip",
    stamp: "Voyager",
    ink: "#2b7f86",
    icon: "M3 16c2 2 4 2 6 0s4-2 6 0 4 2 6 0M6 13l1-6h10l1 6M12 3v4",
    learn: "Agents ask before contacting other sites",
    task: "Ask Pic to visit a neighbor island. Before he talks to another website, you'll be asked. Read the card, then decide.",
    prompt: "Can you visit the Gull Market and bring me back something?",
    lesson: "Each island is a different website with its own agent. Before your browser contacted it for Pic, it asked you. Good agents ask before they reach out to someone new, and respect a no.",
  },
  {
    id: "atlas",
    title: "Chart a site",
    stamp: "Charted",
    ink: "#5b6380",
    icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z",
    learn: "Agent sites can be found and checked",
    task: "Open the Atlas. Each island has a check stamp. Then chart another agentic site's address and see what its check says.",
    prompt: "",
    lesson: "Agentic sites publish a public card, agent-manifest.json, like a sign on the front door. The atlas read that card from your browser and checked that the site's files load and make sense. Pic only reads these cards. He never talks to a stranger's agent.",
  },
  {
    id: "autonomy",
    title: "Give him free time",
    stamp: "On his own",
    ink: "#2c3557",
    icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8",
    learn: "Agents can plan on their own, in the open",
    task: "Press Free time and let Pic decide what to do. Open How Pic thinks to watch, and look for “While nobody was watching”.",
    prompt: "",
    lesson: "Nobody told Pic what to do. He made his own plan from his mood and what he's into, and every step showed up in How Pic thinks. Every six hours he also gets free time on a server while nobody watches, and that's logged too. Letting an agent act on its own is safer when you can see what it did.",
  },
];

export const MISSION_IDS = MISSIONS.map((m) => m.id);
export const STORE_ACTIVE = "pic-mission-active";

const FREE_TIME = /^You have some free time\b/;
const PIZZA = /\bpizza/i;
const HELPER_LABELS = { architect: "architect", navigator: "navigator", diarist: "diarist" };

/** The result inside a tool's result preview, or null. */
function toolResult(preview) {
  try {
    const parsed = JSON.parse(String(preview || ""));
    return parsed?.result ?? parsed;
  } catch {
    return null;
  }
}

/**
 * Clean a missions list from untrusted data (a cove code): known ids only, once each.
 *
 * :param raw: Anything.
 * :return: [{id, at}]
 */
export function cleanMissions(raw) {
  const out = [];
  for (const m of Array.isArray(raw) ? raw : []) {
    if (!MISSION_IDS.includes(m?.id) || out.some((x) => x.id === m.id)) continue;
    const t = Date.parse(m.at);
    out.push({ id: m.id, at: Number.isFinite(t) ? new Date(t).toISOString() : new Date().toISOString() });
  }
  return out;
}

/**
 * Works out when a mission is done, from what happens on the page. No DOM.
 *
 * Events, as {kind, ...}:
 *  - the runtime's trace events: run start/end, tool end, agent start, consent, remote_fetch
 *  - {kind: "page", what: "built" | "trip-home" | "site-checked" | "mind-open", ...}
 */
export class MissionTracker {
  /**
   * :param done: Ids already done.
   * :param frontAgent: The network's front agent, so hand-offs to helpers can be told apart.
   */
  constructor(done = [], frontAgent = "pic") {
    this.done = new Set(done);
    this.frontAgent = frontAgent;
    this.run = null; // {input, free, pizza, tools: [], helpers: Set, origin}
    this.freeFinished = null; // {helpers: [...]} once a free-time run ends
    this.mindOpen = false;
  }

  /**
   * Take one event.
   *
   * :return: [{id, ctx}] Missions this event completed (usually none).
   */
  observe(ev) {
    const out = [];
    const finish = (id, ctx = {}) => {
      if (this.done.has(id)) return;
      this.done.add(id);
      out.push({ id, ctx });
    };
    if (!ev || typeof ev !== "object") return out;

    if (ev.kind === "run" && ev.phase === "start") {
      const input = String(ev.input || "");
      this.run = { input, free: FREE_TIME.test(input), pizza: PIZZA.test(input), tools: [], helpers: new Set(), origin: ev.origin };
    } else if (ev.kind === "agent" && ev.phase === "start" && this.run) {
      if (HELPER_LABELS[ev.agent] && ev.agent !== this.frontAgent && !ev.isTopFrontMan) this.run.helpers.add(HELPER_LABELS[ev.agent]);
    } else if (ev.kind === "tool" && ev.phase === "end" && this.run) {
      this.run.tools.push(ev.tool);
      const r = toolResult(ev.resultPreview);
      if (ev.tool === "website_build" && ev.status !== "error" && r && r.ok !== false) finish("build", { name: r.building?.name || null });
    } else if (ev.kind === "consent" && ev.decision === "declined") {
      finish("consent", { declined: true, host: ev.peerOrigin || null });
    } else if (ev.kind === "run" && ev.phase === "end") {
      const run = this.run;
      this.run = null;
      if (run && ev.status !== "error") {
        if (run.pizza) {
          const acted = run.tools.filter((t) => t !== "website_get_cove_state");
          finish("limits", { acted });
        }
        if (run.free) {
          this.freeFinished = { helpers: [...run.helpers] };
          if (this.mindOpen) finish("autonomy", this.freeFinished);
        }
      }
    } else if (ev.kind === "page") {
      if (ev.what === "built" && ev.by === "pic") finish("build", { name: ev.name || null });
      if (ev.what === "trip-home") finish("consent", { island: ev.island || null, souvenir: ev.souvenir || null });
      if (ev.what === "site-checked") finish("atlas", { brand: ev.brand || null, stamp: ev.stamp || null });
      if (ev.what === "mind-open") {
        this.mindOpen = !!ev.open;
        if (this.mindOpen && this.freeFinished) finish("autonomy", this.freeFinished);
      }
    }
    return out;
  }
}

/**
 * The lesson for a finished mission, with what actually happened when we know it.
 *
 * :param id: Mission id.
 * :param ctx: What the tracker saw.
 * :return: Plain text.
 */
export function lessonFor(id, ctx = {}) {
  const m = MISSIONS.find((x) => x.id === id);
  if (!m) return "";
  if (id === "build" && ctx.name) return `Pic built “${ctx.name}”. ${m.lesson}`;
  if (id === "limits" && ctx.acted?.length) return `${m.lesson} (He did use ${ctx.acted.map((t) => t.replace(/^website_/, "").replace(/_/g, " ")).join(", ")}: check How Pic thinks to see why.)`;
  if (id === "consent" && ctx.declined) return "You said no, so Pic stayed home. That's the whole point: an agent should ask before it contacts another website for you, and respect your answer. Each island is a different site with its own agent.";
  if (id === "consent" && ctx.souvenir) return `Pic came home with ${ctx.souvenir}. ${m.lesson}`;
  if (id === "atlas" && ctx.brand) return `You charted ${ctx.brand}${ctx.stamp ? ` and its check says “${ctx.stamp}”` : ""}. ${m.lesson}`;
  if (id === "autonomy" && ctx.helpers?.length) {
    const two = ctx.helpers.length > 1;
    return `${m.lesson} Did you spot the hand-off? Pic's mind is a small team of agents: he passed part of the job to his ${ctx.helpers.join(" and ")}, ${two ? "helpers that each hold" : "a helper that holds"} only the tools for ${two ? "their" : "that"} job.`;
  }
  return m.lesson;
}

const SVGNS = "http://www.w3.org/2000/svg";

/** A rubber stamp for a mission, as an SVG element. Built one attribute at a time. */
export function stampSvg(mission, earned) {
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", "0 0 64 64");
  svg.setAttribute("class", `stamp-svg${earned ? " earned" : ""}`);
  svg.setAttribute("aria-hidden", "true");
  svg.style.setProperty("--stamp-ink", mission.ink);
  const add = (name, attrs) => {
    const n = document.createElementNS(SVGNS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    svg.append(n);
    return n;
  };
  add("circle", { cx: 32, cy: 32, r: 29, class: "ring" });
  add("circle", { cx: 32, cy: 32, r: 24, class: "ring thin" });
  const g = add("g", { transform: "translate(22 14) scale(.84)" });
  const p = document.createElementNS(SVGNS, "path");
  p.setAttribute("d", mission.icon);
  p.setAttribute("class", "icon");
  g.append(p);
  const word = mission.stamp.toUpperCase();
  const t = add("text", { x: 32, y: 45.5, "text-anchor": "middle", class: "word", textLength: Math.min(34, word.length * 5), lengthAdjust: "spacingAndGlyphs" });
  t.textContent = word;
  return svg;
}

/** The missions UI: the strip in the HUD, the passport dialog, the active-mission bar and the stamp card. */
export class Missions {
  /**
   * :param page: The PicPage. Its state.missions holds progress.
   */
  constructor(page) {
    this.page = page;
    if (!Array.isArray(page.state.missions)) page.state.missions = [];
    this.tracker = new MissionTracker(page.state.missions.map((m) => m.id));
    this.dialog = document.querySelector("#missions-dialog");
    this.strip = document.querySelector("#btn-missions");
    this.bar = document.querySelector("#mission-bar");
    this.toast = document.querySelector("#mission-toast");
    /** Chat turns in flight, and stamps earned during one, shown only once Pic is done. */
    this.turns = 0;
    this.waiting = [];
    this.watchBuilds();
    try {
      this.active = localStorage.getItem(STORE_ACTIVE);
    } catch {
      this.active = null;
    }
    if (!MISSION_IDS.includes(this.active) || this.isDone(this.active)) this.active = null;
    page.events?.addEventListener("page", (e) => this.feed({ kind: "page", ...e.detail }));
    this.watchMindPanel();
    window.addEventListener("resize", () => !this.bar?.hidden && this.placeBar());
    this.strip?.addEventListener("click", () => this.open());
    // The welcome card's "Try the missions" link: put the card away, open the passport.
    document.querySelector("#welcome [data-open-missions]")?.addEventListener("click", () => this.open());
    this.dialog?.querySelector("[data-close]")?.addEventListener("click", () => this.dialog.close());
    this.bar?.querySelector("[data-close]")?.addEventListener("click", () => this.setActive(null));
    this.bar?.querySelector("[data-try]")?.addEventListener("click", () => this.tryIt(this.active));
    this.bar?.querySelector("[data-all]")?.addEventListener("click", () => this.open());
    this.toast?.querySelector("[data-close]")?.addEventListener("click", () => this.hideToast());
    this.toast?.querySelector("[data-next]")?.addEventListener("click", () => {
      const next = this.nextMission();
      this.hideToast();
      if (next) {
        this.setActive(next.id);
        this.tryIt(next.id);
      } else this.open();
    });
    if (new URLSearchParams(location.search).get("missions") === "1" || location.hash === "#missions") this.open();
    this.render();
  }

  isDone(id) {
    return this.page.state.missions.some((m) => m.id === id);
  }

  nextMission() {
    return MISSIONS.find((m) => !this.isDone(m.id)) || null;
  }

  /** Follow the runtime's trace bus. */
  attach(trace) {
    trace.addEventListener("event", (e) => {
      const ev = e.detail;
      if (ev?.kind === "run" && ev.phase === "start") this.setTurns(this.turns + 1);
      this.feed(ev);
      if (ev?.kind === "run" && ev.phase === "end") this.setTurns(Math.max(0, this.turns - 1));
    });
  }

  /** Whether Pic is in the middle of a chat turn (any agent still working). */
  get busy() {
    return this.turns > 0;
  }

  setTurns(n) {
    this.turns = n;
    clearTimeout(this.stuckTimer);
    // A turn that never reports its end shouldn't hide a stamp forever.
    if (n > 0) this.stuckTimer = setTimeout(() => this.setTurns(0), 4 * 60 * 1000);
    this.renderBar();
    this.flush();
  }

  /**
   * A build finishes in two steps: the tool call, then Pic swims to the lot and the
   * building grows. Note when it has really appeared, so the stamp waits for it.
   */
  watchBuilds() {
    const world = this.page.world;
    if (!world?.addBuilding || world.addBuilding.__missions) return;
    const original = world.addBuilding.bind(world);
    world.addBuilding = (record, grow = true) => {
      const out = original(record, grow);
      if (grow) {
        this.lastBuildShown = Date.now();
        setTimeout(() => this.flush(), 1500); // let it finish growing
      }
      return out;
    };
    world.addBuilding.__missions = true;
  }

  /** Show stamps earned during a turn once the turn, and any build it started, is done. */
  flush() {
    if (this.busy || !this.waiting.length) return;
    const ready = this.waiting.filter((w) => w.id !== "build" || (this.lastBuildShown || 0) >= w.at || Date.now() - w.at > 60_000);
    if (!ready.length) {
      clearTimeout(this.buildTimer);
      this.buildTimer = setTimeout(() => this.flush(), 5000);
      return;
    }
    this.waiting = this.waiting.filter((w) => !ready.includes(w));
    // Show one card at a time: the first now, the rest when it closes.
    const first = ready.shift();
    this.waiting.unshift(...ready);
    this.showToast(first.id, first.ctx);
  }

  feed(ev) {
    let finished = [];
    try {
      finished = this.tracker.observe(ev);
    } catch (error) {
      console.warn("Missions: could not read an event", error);
    }
    for (const f of finished) this.complete(f.id, f.ctx);
  }

  watchMindPanel() {
    const btn = document.querySelector("#btn-mind");
    if (!btn) return;
    const report = () => this.feed({ kind: "page", what: "mind-open", open: btn.getAttribute("aria-expanded") === "true" });
    new MutationObserver(report).observe(btn, { attributes: true, attributeFilter: ["aria-expanded"] });
  }

  complete(id, ctx) {
    if (this.isDone(id)) return;
    this.page.state.missions.push({ id, at: new Date().toISOString() });
    if (this.active === id) this.setActive(null);
    this.page.changed();
    this.render();
    this.waiting.push({ id, ctx, at: Date.now() });
    // Let the page finish what it's doing (the reply, the build) before the card shows.
    setTimeout(() => this.flush(), 400);
  }

  setActive(id) {
    this.active = id;
    try {
      if (id) localStorage.setItem(STORE_ACTIVE, id);
      else localStorage.removeItem(STORE_ACTIVE);
    } catch {
      // Storage off: the active mission lasts for this visit.
    }
    this.renderBar();
  }

  /** A started mission takes over from the welcome card, which would cover the chat on phones. */
  closeWelcome() {
    const card = document.querySelector("#welcome");
    if (card && !card.hidden) card.querySelector("[data-dismiss]")?.click();
  }

  open() {
    if (!this.dialog) return;
    this.closeWelcome();
    this.renderDialog();
    if (!this.dialog.open) this.dialog.showModal();
  }

  /** Do the first step of a mission for the visitor: open the right panel and fill in a message. */
  tryIt(id) {
    const m = MISSIONS.find((x) => x.id === id);
    if (!m || (this.busy && id !== "atlas")) return;
    if (this.dialog?.open) this.dialog.close();
    this.closeWelcome();
    if (id === "atlas") {
      document.querySelector("#btn-atlas")?.click();
      const input = document.querySelector("#chart-address");
      if (input && !input.value) input.value = new URL("./", location.href).href.replace(/[?#].*$/, "");
      return;
    }
    if (id === "autonomy") {
      document.querySelector("#btn-free")?.click();
      // On small screens the chat covers How Pic thinks, and this mission is about watching.
      const chat = document.querySelector("#btn-chat");
      if (window.innerWidth <= 900 && chat?.getAttribute("aria-expanded") === "true") chat.click();
      const mind = document.querySelector("#btn-mind");
      if (mind && mind.getAttribute("aria-expanded") !== "true") mind.click();
      return;
    }
    // A trip needs some energy. A learner shouldn't get stuck on a sleepy seal, so before
    // the trip mission he takes a quick nap, out loud, and the nap shows in How Pic thinks.
    if (id === "consent") this.page.powerNap?.();
    const chat = document.querySelector("#btn-chat");
    if (chat && chat.getAttribute("aria-expanded") !== "true") chat.click();
    const input = document.querySelector("#ns-input");
    if (!input) return;
    input.value = m.prompt;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus({ preventScroll: true });
  }

  render() {
    this.renderStrip();
    this.renderBar();
    if (this.dialog?.open) this.renderDialog();
  }

  renderStrip() {
    if (!this.strip) return;
    const done = MISSIONS.filter((m) => this.isDone(m.id)).length;
    const dots = this.strip.querySelector(".mission-dots");
    dots.textContent = "";
    for (const m of MISSIONS) {
      const d = document.createElement("span");
      d.className = `mission-dot${this.isDone(m.id) ? " done" : ""}`;
      d.style.setProperty("--stamp-ink", m.ink);
      dots.append(d);
    }
    this.strip.querySelector(".mission-count").textContent = `${done}/${MISSIONS.length}`;
    this.strip.setAttribute("aria-label", `Missions: ${done} of ${MISSIONS.length} stamps earned. Open the missions.`);
  }

  renderBar() {
    if (!this.bar) return;
    const m = MISSIONS.find((x) => x.id === this.active);
    this.bar.hidden = !m;
    document.body.classList.toggle("mission-active", !!m);
    if (!m) return;
    this.placeBar();
    const n = MISSIONS.indexOf(m) + 1;
    this.bar.querySelector(".mission-bar-title").textContent = `Mission ${n} of ${MISSIONS.length}: ${m.title}`;
    this.bar.querySelector(".mission-bar-task").textContent = m.task;
    const tryBtn = this.bar.querySelector("[data-try]");
    tryBtn.textContent = this.busy && m.id !== "atlas" ? "Pic is busy…" : m.id === "atlas" ? "Open the atlas" : m.id === "autonomy" ? "Press Free time" : "Write it for me";
    tryBtn.disabled = this.busy && m.id !== "atlas";
  }

  /** Sit the mission card just above the toolbar, whatever height the toolbar wraps to. */
  placeBar() {
    const bar = document.querySelector(".toolbar");
    if (!bar || !this.bar) return;
    const gap = window.innerHeight - bar.getBoundingClientRect().top + 10;
    if (gap > 0 && gap < window.innerHeight / 2) this.bar.style.bottom = `${Math.round(gap)}px`;
  }

  renderDialog() {
    const list = this.dialog.querySelector("#mission-list");
    list.textContent = "";
    MISSIONS.forEach((m, i) => {
      const done = this.isDone(m.id);
      const li = document.createElement("li");
      li.className = `mission${done ? " done" : ""}`;
      li.append(stampSvg(m, done));
      const body = document.createElement("div");
      body.className = "mission-body";
      const h = document.createElement("h3");
      h.textContent = `${i + 1}. ${m.title}`;
      const learn = document.createElement("p");
      learn.className = "mission-learn";
      learn.textContent = `Learn: ${m.learn}`;
      const task = document.createElement("p");
      task.textContent = done ? lessonFor(m.id) : m.task;
      if (done) task.className = "mission-lesson";
      body.append(h, learn, task);
      if (!done) {
        const go = document.createElement("button");
        go.type = "button";
        go.className = "small";
        go.textContent = this.active === m.id ? "Keep going" : "Start";
        go.addEventListener("click", () => {
          this.setActive(m.id);
          this.tryIt(m.id);
        });
        body.append(go);
      }
      li.append(body);
      list.append(li);
    });
    const done = MISSIONS.filter((m) => this.isDone(m.id)).length;
    this.dialog.querySelector("#missions-progress").textContent = done === MISSIONS.length
      ? "All five stamps! You've seen how an AI agent works: tools, limits, consent, discovery and autonomy."
      : `${done} of ${MISSIONS.length} stamps. Each mission takes about two minutes, in any order.`;
  }

  showToast(id, ctx) {
    if (!this.toast) return;
    const m = MISSIONS.find((x) => x.id === id);
    const holder = this.toast.querySelector(".toast-stamp");
    holder.textContent = "";
    holder.append(stampSvg(m, true));
    this.toast.querySelector(".toast-title").textContent = `Stamp earned: ${m.stamp}`;
    this.toast.querySelector(".toast-lesson").textContent = lessonFor(id, ctx);
    const next = this.nextMission();
    this.toast.querySelector("[data-next]").textContent = next ? `Next: ${next.title}` : "See all stamps";
    this.toast.hidden = false;
    this.toast.classList.remove("show");
    void this.toast.offsetWidth;
    this.toast.classList.add("show");
  }

  hideToast() {
    if (this.toast) this.toast.hidden = true;
    if (this.waiting.length) setTimeout(() => this.flush(), 300);
  }
}
