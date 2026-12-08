// "How Pic thinks": a live, plain-language view of Pic's two kinds of decisions.
//
//  - Instinct: the page's own habits in js/app.js (wander when bored, nap when sleepy,
//    head for the fish bucket when hungry). No AI involved.
//  - Thinking: the agent network in the browser runtime. The front agent talks with the
//    visitor and hands bigger jobs to helper agents (architect, navigator, diarist; see
//    pic_the_seal.hocon). Each model step, each website_* tool call, each hand-off to a
//    helper and each visit to another site's agent arrives on the runtime's trace bus,
//    and is shown here as it happens, with a thought cloud over Pic in the 3D cove.
//
// Everything here stays in this browser. The panel shows the visitor's own message back
// to them, never their key, and the raw details are behind a "details" toggle.

const MAX_TURNS = 6;
const MAX_INSTINCTS = 8;

/** Short, Pic-voiced thought clouds for each tool. */
const CLOUDS = {
  website_get_cove_state: "hmm... what's going on?",
  website_go_to_place: "I know where I'm going!",
  website_do_trick: "watch this...",
  website_toss_fish: "fish?!",
  website_write_journal: "I should write this down",
  website_build: "I have an idea...",
  website_remove_building: "out with the old...",
  website_set_sail: "adventure time!",
  website_come_home: "home sweet cove",
  website_get_atlas: "where have I been?",
  website_new_interest: "ooh... I love this",
  website_note_interest: "huh, interesting!",
  website_draw: "*sketch sketch*",
  website_make_stamp: "I'll make my own tool!",
};

/**
 * The agents in the seal's mind, as pic_the_seal.hocon names them. The front agent
 * first. Each says in plain words what it does. Tests check this matches the network.
 */
export const TEAM = [
  { id: "pic", label: "Front agent", about: "talks with you, looks around the cove, moves, does tricks and takes fish. It hands bigger jobs to a helper." },
  { id: "architect", label: "Architect", about: "designs buildings from simple shapes and builds them, or takes one down." },
  { id: "navigator", label: "Navigator", about: "sails to a neighbor island, asks that island's own agent, and comes home with a souvenir." },
  { id: "diarist", label: "Diarist", about: "writes the journal and keeps interests, drawings and stamps." },
];
export const HELPERS = new Map(TEAM.slice(1).map((a) => [a.id, a]));

const nice = (id) => String(id || "").replace(/_/g, " ");
const clip = (text, n) => {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};
const secs = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);

/** Plain-language lines for trace events. Exported for tests. */
export class Explain {
  /**
   * :param islands: Map of tool name to island info ({name, host}), for partner-site tools.
   */
  constructor(islands = new Map()) {
    this.islands = islands;
    this.islandNames = new Map([...islands.values()].filter((i) => i.id).map((i) => [i.id, i.name]));
  }

  islandName(id) {
    return this.islandNames.get(id) || nice(id);
  }

  /** What Pic decided to do, from a tool call. */
  toolStart(name, args = {}) {
    const island = this.islands.get(name);
    if (island) return `Asked ${island.name}'s agent: "${clip(args.request ?? JSON.stringify(args), 90)}"`;
    const helper = HELPERS.get(name);
    if (helper) return `Handed the job to the ${helper.label.toLowerCase()}: "${clip(args.request ?? JSON.stringify(args), 90)}"`;
    switch (name) {
      case "website_get_cove_state": return "Looked around the cove: mood, places, lots and journal.";
      case "website_go_to_place": return `Decided to go to the ${nice(args.place)}${args.say ? ` ("${clip(args.say, 40)}")` : ""}.`;
      case "website_do_trick": return `Decided to do a ${nice(args.trick)}.`;
      case "website_toss_fish": return `Took the ${nice(args.kind)} the visitor offered${args.note ? `, with the word "${clip(args.note, 30)}"` : ""}.`;
      case "website_write_journal": return `Wrote in the journal: "${clip(args.text, 90)}"`;
      case "website_build": return `Designed "${clip(args.name, 40)}" (${Array.isArray(args.parts) ? args.parts.length : "?"} parts) for the ${nice(args.lot)}.`;
      case "website_remove_building": return "Decided to take a building down.";
      case "website_set_sail": return `Set sail for ${this.islandName(args.island)}.`;
      case "website_come_home": return `Swam home from ${this.islandName(args.island)}${args.souvenir ? ` with a souvenir: ${clip(args.souvenir, 40)}` : ""}.`;
      case "website_get_atlas": return "Checked his atlas of the agentic web.";
      case "website_new_interest": return `Got really into ${clip(args.topic, 40)}${args.spark ? ` (${clip(args.spark, 70)})` : ""}.`;
      case "website_note_interest": return `Noted about ${nice(String(args.interest || "").replace(/^i-/, ""))}: "${clip(args.note, 90)}"`;
      case "website_draw": return `Drew "${clip(args.title, 40)}" (${Array.isArray(args.marks) ? args.marks.length : "?"} marks)${args.price ? `, for trade: ${clip(args.price, 30)}` : ""}.`;
      case "website_make_stamp": return `Made himself a drawing tool: the "${clip(args.name, 30)}" stamp.`;
      default: return `Used ${nice(name)}.`;
    }
  }

  /** How it went, from the end of a tool call. */
  toolEnd(name, ev) {
    if (ev.status === "error") return { ok: false, text: `Failed: ${clip(ev.error, 120)}` };
    const preview = String(ev.resultPreview || "");
    let parsed = null;
    try {
      parsed = JSON.parse(preview);
    } catch {
      parsed = null;
    }
    const result = parsed?.result ?? parsed;
    if (result && result.ok === false) return { ok: false, text: `Not done: ${clip(result.reason, 120)}` };
    if (/^(The user declined|Skipped|Error from)/.test(preview)) return { ok: false, text: clip(preview, 120) };
    if (this.islands.has(name) || HELPERS.has(name)) {
      let reply = preview;
      try {
        reply = JSON.parse(preview).text ?? preview;
      } catch {
        // A cut-off preview is not valid JSON: show the text field as far as it goes.
        reply = /"text":"((?:[^"\\]|\\.)*)/.exec(preview)?.[1]?.replace(/\\n/g, " ") ?? preview;
      }
      return { ok: true, text: `${HELPERS.has(name) ? `The ${HELPERS.get(name).label.toLowerCase()} reported` : "Reply"}: "${clip(reply, 160)}"` };
    }
    return { ok: true, text: "Done." };
  }

  /** The cloud over Pic for a tool call. */
  cloud(name) {
    if (this.islands.has(name)) return `asking ${this.islands.get(name).name}...`;
    if (HELPERS.has(name)) return `over to my ${HELPERS.get(name).label.toLowerCase()}...`;
    return CLOUDS[name] || "hmm...";
  }

  /** What the model chose to do at the end of one step. */
  modelEnd(ev, visiting = "") {
    const calls = ev.toolCalls || [];
    const dur = ev.durationMs ? ` for ${secs(ev.durationMs)}` : "";
    if (visiting && ev.status !== "error") return `${visiting}'s own agent thought${dur}, then answered.`;
    if (ev.status === "error") return `Thinking failed: ${clip(ev.error, 120)}`;
    if (ev.status === "steered") return "Stopped to read your new message.";
    if (!calls.length) return `Thought${dur}, then decided to answer.`;
    const what = calls.map((c) => (this.islands.has(c) ? `ask ${this.islands.get(c).name}` : HELPERS.has(c) ? `hand it to the ${HELPERS.get(c).label.toLowerCase()}` : nice(c.replace(/^website_/, "")))).join(", ");
    return `Thought${dur}, then decided to: ${what}.`;
  }
}

/** The "How Pic thinks" panel and the thought cloud. */
export class Mind {
  /**
   * :param page: The PicPage (for the world, to show clouds and target rings).
   * :param panel: The panel element, holding an <ol class="mind-list">.
   * :param islands: Map of island tool names to {name}.
   */
  constructor(page, panel, islands = new Map()) {
    this.page = page;
    this.panel = panel;
    this.list = panel.querySelector(".mind-list");
    this.instinctList = panel.querySelector(".instinct-list");
    this.explain = new Explain(islands);
    this.turns = [];
    this.spans = new Map(); // span id -> {li, kind}
    this.helperSpans = new Map(); // agent span id -> helper, for a helper's own steps
    this.steps = 0;
    this.showTeam();
  }

  /** Who does the thinking: the agents in the network, in plain words. */
  showTeam() {
    const intro = this.panel.querySelector(".mind-intro");
    if (!intro || this.panel.querySelector(".mind-team")) return;
    const box = document.createElement("div");
    box.className = "mind-team";
    const p = document.createElement("p");
    p.textContent = "The thinking is done by a small team of AI agents that work together. Each one has only the tools for its own job:";
    const ul = document.createElement("ul");
    for (const a of TEAM) {
      const li = document.createElement("li");
      const b = document.createElement("b");
      b.textContent = a.label;
      li.append(b, document.createTextNode(` ${a.about}`));
      ul.append(li);
    }
    box.append(p, ul);
    intro.after(box);
  }

  /** The helper agent a span belongs to, or null for the front agent. */
  helperOf(ev) {
    return this.helperSpans.get(ev.parent) || null;
  }

  /** Listen to the runtime's trace bus. */
  attach(trace) {
    trace.addEventListener("event", (e) => {
      try {
        this.onEvent(e.detail);
      } catch (error) {
        console.warn("How Pic thinks: could not show an event", error);
      }
    });
    this.panel.querySelector(".mind-empty")?.removeAttribute("hidden");
  }

  /**
   * What Pic did the last time he had free time on his own (from the brain job, in the
   * shared state). Lines are plain text written by tools/brain/run.mjs.
   */
  showLastRun(run) {
    const box = this.panel.querySelector(".mind-away");
    if (!box || !run || !Array.isArray(run.steps)) return;
    box.textContent = "";
    const h = document.createElement("h3");
    h.textContent = "While nobody was watching";
    const when = document.createElement("p");
    when.className = "hint";
    const at = new Date(run.at);
    when.textContent = `Pic's brain job gave him free time ${Number.isNaN(at.getTime()) ? "recently" : at.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}${run.model ? `, thinking with ${clip(run.model, 40)}` : ""}.${run.focus ? ` Plan: ${clip(run.focus, 80)}.` : ""} What he did:`;
    const ol = document.createElement("ol");
    ol.className = "mind-steps";
    for (const step of run.steps.slice(0, 16)) {
      const li = document.createElement("li");
      li.className = "mind-step act";
      li.textContent = clip(step, 200);
      ol.append(li);
    }
    box.append(h, when, ol);
    box.hidden = false;
  }

  /** A habit the page acted on, with its reason. */
  instinct(text) {
    if (!this.instinctList) return;
    const li = document.createElement("li");
    const time = document.createElement("time");
    time.textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    li.append(time, document.createTextNode(` ${text}`));
    this.instinctList.prepend(li);
    while (this.instinctList.children.length > MAX_INSTINCTS) this.instinctList.lastElementChild.remove();
  }

  onEvent(ev) {
    if (ev.kind === "run" && ev.phase === "start") return this.startTurn(ev);
    if (ev.kind === "run" && ev.phase === "end") return this.endTurn(ev);
    if (!this.current) return;
    if (ev.kind === "agent" && ev.phase === "start") {
      const helper = HELPERS.get(ev.agent);
      if (helper && !ev.isTopFrontMan && (!ev.origin || ev.origin === this.current.origin)) this.helperSpans.set(ev.id, helper);
      return;
    }
    if (ev.kind === "model_call" && ev.phase === "start") {
      this.steps += 1;
      const visiting = ev.origin && ev.origin !== this.current.origin ? this.visiting || ev.origin : "";
      if (visiting) this.steps -= 1;
      const helper = this.helperOf(ev);
      const who = helper ? `The ${helper.label.toLowerCase()} is thinking…` : "Thinking…";
      const li = this.row("think", visiting ? `${visiting}'s own agent is thinking, here in your browser…` : `${who} (step ${this.steps})`, `Model ${ev.model || "?"} via ${ev.routerHost || "?"}. Tools it may use: ${(ev.toolNames || []).join(", ") || "none"}.`, helper);
      this.spans.set(ev.id, { li, kind: "think", visiting, helper });
      if (ev.origin === this.current.origin) this.page.world?.think("hmm…", 30);
      return;
    }
    if (ev.kind === "model_call" && ev.phase === "end") {
      const s = this.spans.get(ev.id);
      if (!s) return;
      const usage = ev.usage ? ` Tokens: ${ev.usage.prompt_tokens ?? ev.usage.input_tokens ?? "?"} in, ${ev.usage.completion_tokens ?? ev.usage.output_tokens ?? "?"} out.` : "";
      const said = this.explain.modelEnd(ev, s.visiting);
      this.setText(s.li, s.helper ? `${s.helper.label}: ${said}` : said, ev.status === "error" ? "bad" : "");
      this.addDetail(s.li, `${ev.respModel ? `Answered by ${ev.respModel}.` : ""}${usage}`);
      return;
    }
    if (ev.kind === "tool" && ev.phase === "start") {
      const helper = this.helperOf(ev);
      const text = this.explain.toolStart(ev.tool, ev.args);
      const li = this.row("act", helper ? `${helper.label}: ${text}` : text, `${ev.tool}(${clip(JSON.stringify(ev.args || {}), 600)})`, helper);
      this.spans.set(ev.id, { li, kind: "act", tool: ev.tool });
      const island = this.explain.islands.get(ev.tool);
      if (island) this.visiting = island.name;
      this.page.world?.think(this.explain.cloud(ev.tool), 8);
      this.markFor(ev.tool, ev.args || {});
      return;
    }
    if (ev.kind === "tool" && ev.phase === "end") {
      const s = this.spans.get(ev.id);
      if (!s) return;
      const r = this.explain.toolEnd(s.tool, ev);
      const out = document.createElement("p");
      out.className = `mind-result ${r.ok ? "ok" : "bad"}`;
      out.textContent = `${r.ok ? "✓" : "✗"} ${r.text}${ev.durationMs ? ` (${secs(ev.durationMs)})` : ""}`;
      s.li.querySelector(".mind-body").append(out);
      return;
    }
    if (ev.kind === "remote_fetch" && ev.phase === "start") {
      this.row("net", `Read ${ev.peerOrigin}'s public agent card (agent-manifest.json and its network).`, ev.url || "");
      return;
    }
    if (ev.kind === "consent") {
      this.row("net", `You were asked before Pic contacted ${ev.peerOrigin}: ${ev.decision}.`, "");
    }
  }

  startTurn(ev) {
    this.steps = 0;
    this.spans.clear();
    this.helperSpans.clear();
    const turn = document.createElement("li");
    turn.className = "mind-turn";
    const head = document.createElement("p");
    head.className = "mind-ask";
    head.textContent = `You said: “${clip(ev.input, 120)}”`;
    const ol = document.createElement("ol");
    ol.className = "mind-steps";
    turn.append(head, ol);
    this.list.prepend(turn);
    while (this.list.children.length > MAX_TURNS) this.list.lastElementChild.remove();
    this.current = { li: turn, ol, origin: ev.origin, started: ev.t };
    this.panel.querySelector(".mind-empty")?.setAttribute("hidden", "");
  }

  endTurn(ev) {
    if (!this.current) return;
    const tools = [...this.spans.values()].filter((s) => s.kind === "act").length;
    const p = document.createElement("p");
    p.className = `mind-done ${ev.status === "error" ? "bad" : ""}`;
    p.textContent = ev.status === "error"
      ? `Stopped with an error after ${secs(ev.durationMs || 0)}: ${clip(ev.error, 140)}`
      : `Answered in ${secs(ev.durationMs || 0)} · ${this.steps} thinking step${this.steps === 1 ? "" : "s"} · ${tools} action${tools === 1 ? "" : "s"}.`;
    this.current.li.append(p);
    this.current = null;
    this.page.world?.think("");
  }

  /** Ring the spot Pic just chose, so the decision shows in the 3D cove. */
  markFor(tool, args) {
    const w = this.page.world;
    if (!w?.markPlace) return;
    if (tool === "website_go_to_place") w.markPlace(args.place, "#ef5b77");
    else if (tool === "website_build") w.markPlace(args.lot, "#f6c35b");
    else if (tool === "website_set_sail") this.page.markIsland?.(args.island);
  }

  row(kind, text, detail, helper = null) {
    const li = document.createElement("li");
    li.className = `mind-step ${kind}${helper ? " helper" : ""}`;
    const icon = document.createElement("span");
    icon.className = "mind-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = { think: "💭", act: "🦭", net: "🌐" }[kind] || "•";
    const body = document.createElement("div");
    body.className = "mind-body";
    const p = document.createElement("p");
    p.className = "mind-text";
    p.textContent = text;
    body.append(p);
    li.append(icon, body);
    if (detail) this.addDetail(li, detail);
    (this.current?.ol || this.list).append(li);
    li.scrollIntoView?.({ block: "nearest" });
    return li;
  }

  setText(li, text, cls) {
    const p = li.querySelector(".mind-text");
    p.textContent = text;
    if (cls) p.classList.add(cls);
  }

  addDetail(li, text) {
    if (!text) return;
    let d = li.querySelector("details");
    if (!d) {
      d = document.createElement("details");
      const s = document.createElement("summary");
      s.textContent = "details";
      const pre = document.createElement("code");
      d.append(s, pre);
      li.querySelector(".mind-body").append(d);
    }
    const code = d.querySelector("code");
    code.textContent = code.textContent ? `${code.textContent}\n${text}` : text;
  }
}
