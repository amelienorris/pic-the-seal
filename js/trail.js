// The first-minute chat: what a visitor sees while Pic works and right after he answers.
//
//  - friendlyStatus(): the runtime's one-line "working" status ("Running Website Set
//    Sail…", "Contacting Islands Gull Market Gull Market…") in plain words.
//  - TrailRecorder: follows the runtime's trace bus for one turn and keeps a short list
//    of what Pic did: tools he chose, which teammate agent took a job, which site he
//    contacted, and what was allowed or refused. No DOM, so tests can drive it.
//  - ChatTrail: shows that list as a small collapsible "How Pic got there" under each
//    reply, with a link to the full "How Pic thinks" panel.
//
// Everything here stays in this browser.
import { Explain, HELPERS } from "./mind.js";

const MAX_LINES = 7;

/** What each website tool looks like while it runs, for the status line. */
const DOING = {
  "get cove state": "Looking around the cove",
  "go to place": "Heading over",
  "do trick": "Doing a trick",
  "toss fish": "Catching the fish",
  "write journal": "Writing in the journal",
  "build": "Building",
  "remove building": "Taking a building down",
  "set sail": "Setting sail",
  "come home": "Swimming home",
  "get atlas": "Checking the atlas",
  "new interest": "Getting into something new",
  "note interest": "Taking notes",
  "draw": "Sketching",
  "make stamp": "Making a stamp",
};

const helperByLabel = (label) => [...HELPERS.values()].find((h) => h.label.toLowerCase() === String(label).trim().toLowerCase());

/**
 * The runtime's status line in plain words. Text it doesn't know comes back unchanged,
 * and so does text this already rewrote, so it is safe to run on every change.
 *
 * :param text: The runtime's status text.
 * :param name: What the visitor calls the seal.
 * :param islandNames: Names of the neighbor islands ("Gull Market", …).
 * :return: The text to show.
 */
export function friendlyStatus(text, name = "Pic", islandNames = []) {
  const t = String(text || "").trim();
  const island = islandNames.find((n) => t.toLowerCase().includes(n.toLowerCase()));
  const front = (who) => /^(pic|an agent)$/i.test(who.trim()) || who.trim() === name;
  let m;
  if (/^Planning your request/.test(t)) return `${name} is thinking…`;
  if ((m = /^Contacting (.+)…$/.exec(t))) return `Visiting ${island || "another site"}…`;
  if ((m = /^Asking (.+)…$/.exec(t))) {
    const h = helperByLabel(m[1]);
    return h ? `Handing this to the ${h.label.toLowerCase()}…` : island ? `Asking ${island}…` : t;
  }
  if ((m = /^Running Website (.+)…$/.exec(t))) return `${DOING[m[1].toLowerCase()] || "Working"}…`;
  if ((m = /^(.+) is working…$/.exec(t))) {
    if (front(m[1])) return `${name} is thinking…`;
    const h = helperByLabel(m[1]);
    return h ? `The ${h.label.toLowerCase()} is on it…` : `${m[1]} is answering…`;
  }
  if (/^Website .+ finished; reviewing the result…$/.test(t)) return `${name} is checking how that went…`;
  if ((m = /^(.+) finished; (bringing the answer together|reviewing the result)…$/.exec(t))) {
    if (front(m[1])) return `${name} is writing the answer…`;
    const h = helperByLabel(m[1]);
    if (h) return `The ${h.label.toLowerCase()} reported back…`;
    return `${island || m[1]} answered…`;
  }
  if (/could not complete; continuing/.test(t)) return "That step didn't work out. Carrying on…";
  return t;
}

/** Follows the trace bus and keeps a short record of each turn. Exported for tests. */
export class TrailRecorder {
  /**
   * :param islands: Map of island tool name to {name, id}, as for "How Pic thinks".
   */
  constructor(islands = new Map()) {
    this.explain = new Explain(islands);
    this.islands = islands;
    this.turn = null;
  }

  /**
   * Take one trace event.
   *
   * :return: The finished turn on its "run end" event, else null.
   */
  onEvent(ev) {
    if (ev.kind === "run" && ev.phase === "start") {
      this.turn = { input: String(ev.input || ""), origin: ev.origin, lines: [], steps: 0, agents: new Set(["pic"]), spans: new Map(), helpers: new Map() };
      return null;
    }
    const turn = this.turn;
    if (!turn) return null;
    const away = ev.origin && turn.origin && ev.origin !== turn.origin;
    if (ev.kind === "run" && ev.phase === "end") {
      this.turn = null;
      const { spans, helpers, ...done } = turn;
      // A "no" already shown on the visit it stopped doesn't need its own line.
      if (done.lines.some((l) => l.declined)) done.lines = done.lines.filter((l) => l.kind !== "consent");
      return { ...done, status: ev.status, error: ev.error || "", durationMs: ev.durationMs || 0 };
    }
    if (ev.kind === "agent" && ev.phase === "start") {
      const helper = HELPERS.get(ev.agent);
      if (helper && !ev.isTopFrontMan && !away) turn.helpers.set(ev.id, helper);
      return null;
    }
    if (ev.kind === "model_call" && ev.phase === "start" && !away) {
      turn.steps += 1;
      return null;
    }
    if (ev.kind === "tool" && ev.phase === "start" && !away) {
      const helper = turn.helpers.get(ev.parent) || null;
      if (helper) turn.agents.add(helper.id);
      if (HELPERS.has(ev.tool)) turn.agents.add(ev.tool);
      const island = this.islands.get(ev.tool);
      const kind = ev.tool === "website_get_cove_state" ? "look" : island ? "site" : HELPERS.has(ev.tool) ? "team" : "act";
      // Looking around is worth saying once per turn, not once per agent.
      if (kind === "look" && turn.lines.some((l) => l.kind === "look")) return null;
      const text = this.explain.toolStart(ev.tool, ev.args || {});
      const line = { kind, text: helper ? `${helper.label}: ${text}` : text, ok: true, note: "" };
      turn.lines.push(line);
      turn.spans.set(ev.id, { line, tool: ev.tool });
      return null;
    }
    if (ev.kind === "tool" && ev.phase === "end") {
      const span = turn.spans.get(ev.id);
      if (!span) return null;
      const r = this.explain.toolEnd(span.tool, ev);
      span.line.ok = r.ok;
      if (/^The user declined/.test(String(ev.resultPreview || ""))) {
        span.line.declined = true;
        span.line.note = "You said no, so Pic skipped this.";
        return null;
      }
      if (!r.ok || span.line.kind === "site") span.line.note = r.text.length > 110 ? `${r.text.slice(0, 109)}…` : r.text;
      return null;
    }
    if (ev.kind === "consent") {
      const yes = /allow|approve|yes|accept|grant/i.test(String(ev.decision));
      turn.lines.push({ kind: "consent", text: yes ? `You allowed contact with ${ev.peerOrigin}.` : `You said no to contacting ${ev.peerOrigin}.`, ok: yes, note: "" });
    }
    return null;
  }
}

/** One line of the summary: "How Pic got there · 4 steps · 2 agents". */
export function trailSummary(turn) {
  const actions = turn.lines.filter((l) => l.kind !== "consent").length;
  const parts = [`${actions} step${actions === 1 ? "" : "s"}`];
  if (turn.agents.size > 1) parts.push(`${turn.agents.size} agents`);
  if (turn.lines.some((l) => l.declined)) parts.push("you said no to one");
  else if (turn.lines.some((l) => !l.ok)) parts.push("something was refused");
  return `How Pic got there · ${parts.join(" · ")}`;
}

/** Shows each turn's trail under its reply in the chat. */
export class ChatTrail {
  /**
   * :param msgs: The chat's message list (#ns-msgs).
   * :param islands: Map of island tool names to {name, id}.
   * :param openMind: Opens the "How Pic thinks" panel.
   */
  constructor(msgs, islands, openMind) {
    this.msgs = msgs;
    this.recorder = new TrailRecorder(islands);
    this.openMind = openMind;
    this.shown = 0;
    this.lastReply = null;
    this.waiting = null;
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (this.isReply(n)) this.onReply(n);
    }).observe(msgs, { childList: true });
  }

  isReply(el) {
    return el?.classList?.contains("ns-msg") && el.classList.contains("bot")
      && !el.matches(".ns-turn-status, .ns-consent, .ns-linker, .ns-action-window");
  }

  attach(trace) {
    trace.addEventListener("event", (e) => {
      const ev = e.detail;
      if (ev.kind === "run" && ev.phase === "start" && !this.recorder.turn) this.lastReply = null;
      let done = null;
      try {
        done = this.recorder.onEvent(ev);
      } catch (error) {
        console.warn("Pic's chat trail: could not follow an event", error);
      }
      if (!done || !done.lines.length) return;
      if (this.lastReply?.isConnected) this.show(done, this.lastReply);
      else this.waiting = { turn: done, until: Date.now() + 8000 };
    });
  }

  onReply(el) {
    this.lastReply = el;
    if (this.waiting && Date.now() < this.waiting.until) this.show(this.waiting.turn, el);
    this.waiting = null;
  }

  show(turn, reply) {
    if (reply.nextElementSibling?.classList.contains("pic-trail")) return;
    const box = document.createElement("details");
    box.className = "pic-trail";
    // The first trail starts open, so a first-time visitor sees what it is.
    if (this.shown === 0) box.open = true;
    this.shown += 1;
    const summary = document.createElement("summary");
    summary.textContent = trailSummary(turn);
    const ol = document.createElement("ol");
    for (const line of turn.lines.slice(0, MAX_LINES)) {
      const li = document.createElement("li");
      li.className = `trail-${line.kind}${line.ok ? "" : " refused"}`;
      li.append(line.text);
      if (line.note) {
        const note = document.createElement("span");
        note.className = "trail-note";
        note.textContent = `${line.ok ? "✓" : "✗"} ${line.note}`;
        li.append(" ", note);
      }
      ol.append(li);
    }
    const more = document.createElement("button");
    more.type = "button";
    more.className = "trail-more";
    const extra = turn.lines.length - MAX_LINES;
    more.textContent = extra > 0 ? `${extra} more, and every thinking step, in How Pic thinks` : "See every thinking step in How Pic thinks";
    more.addEventListener("click", () => this.openMind());
    box.append(summary, ol, more);
    reply.after(box);
    if (this.msgs.scrollHeight - this.msgs.scrollTop - this.msgs.clientHeight < 200) this.msgs.scrollTop = this.msgs.scrollHeight;
  }
}

/**
 * Keep the runtime's in-chat status line in plain words.
 *
 * :param msgs: The chat's message list (#ns-msgs).
 * :param getName: Returns what the visitor calls the seal.
 * :param islandNames: Names of the neighbor islands.
 */
export function watchStatusLine(msgs, getName, islandNames) {
  const fix = () => {
    const el = msgs.querySelector(".ns-turn-status-text");
    if (!el) return;
    const want = friendlyStatus(el.textContent, getName(), islandNames);
    if (want !== el.textContent) el.textContent = want;
  };
  new MutationObserver(fix).observe(msgs, { childList: true, subtree: true, characterData: true });
}
