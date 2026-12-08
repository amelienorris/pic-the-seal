// Pic's atlas of the agentic web: a hand-drawn chart of the sites Pic knows, the trips
// he has taken and what each site's agent card says about it.
//
// Every card is read live from that site's public agent-manifest.json, the way any agent
// on the open agentic web would discover it. Visitors can also chart a site by its
// address: the atlas reads its card and shows it as a sighting. Pic only visits the
// islands his network lists, so a sighting is never contacted by the agent.
import { ISLANDS } from "./world/islands.js";
import { verifySite, stampFor } from "./verify.js";

const SIGHTINGS_KEY = "pic-atlas-sightings-v1";
const MAX_SIGHTINGS = 8;
const SVG = "http://www.w3.org/2000/svg";

/** Read a site's agent card. Exported for tests. */
export async function readAgentCard(address, fetchImpl = fetch) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return { ok: false, reason: "That isn't a full web address. It should start with https://" };
  }
  if (!["https:", "http:"].includes(url.protocol)) return { ok: false, reason: "Only http and https addresses work." };
  if (url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    return { ok: false, reason: "Use the https address of the site." };
  }
  const manifestUrl = url.pathname.endsWith(".json") ? url : new URL("agent-manifest.json", url.href.endsWith("/") ? url : `${url.href}/`);
  let res;
  try {
    res = await fetchImpl(manifestUrl.href, { credentials: "omit", cache: "no-cache" });
  } catch {
    return { ok: false, reason: `Couldn't reach ${url.host}. It may not share its agent card with other sites.` };
  }
  if (!res.ok) return { ok: false, reason: `${url.host} has no agent card at ${manifestUrl.pathname} (HTTP ${res.status}).` };
  let manifest;
  try {
    manifest = await res.json();
  } catch {
    return { ok: false, reason: "Its agent-manifest.json isn't valid JSON." };
  }
  const net = Array.isArray(manifest.networks) ? manifest.networks[0] : null;
  if (!net || typeof net.name !== "string") return { ok: false, reason: "Its agent card lists no agent network." };
  const text = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  return {
    ok: true,
    card: {
      address: manifestUrl.href.replace(/agent-manifest\.json$/, ""),
      host: manifestUrl.host,
      brand: text(manifest.brand, 60) || net.name,
      network: text(net.name, 60),
      frontMan: text(net.front_man, 40),
      description: text(net.description, 240),
      samples: (Array.isArray(net.sample_queries) ? net.sample_queries : []).filter((q) => typeof q === "string").slice(0, 3).map((q) => q.slice(0, 90)),
      actions: Array.isArray(manifest.actions?.agentTools) ? manifest.actions.agentTools.length : 0,
      peerMode: text(manifest.peer_policy?.mode, 20) || "unknown",
      peers: Array.isArray(manifest.allowed_peers) ? manifest.allowed_peers.length : 0,
    },
  };
}

export class Atlas {
  constructor(page) {
    this.page = page;
    this.dialog = document.querySelector("#atlas-dialog");
    this.cards = new Map(); // island id -> card result
    this.checks = new Map(); // address -> site check result (js/verify.js), this visit only
    if (!this.dialog) return;
    document.querySelector("#btn-atlas")?.addEventListener("click", () => this.open());
    this.dialog.querySelector("[data-close]").addEventListener("click", () => this.dialog.close());
    this.dialog.querySelector("#chart-form").addEventListener("submit", (e) => {
      e.preventDefault();
      this.chart(new FormData(e.target).get("address"));
    });
    if (location.hash === "#atlas") this.open();
  }

  sightings() {
    try {
      return JSON.parse(localStorage.getItem(SIGHTINGS_KEY) || "[]").slice(0, MAX_SIGHTINGS);
    } catch {
      return [];
    }
  }

  async open() {
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
    await Promise.all(Object.values(ISLANDS).map(async (island) => {
      if (!this.cards.has(island.id)) this.cards.set(island.id, await readAgentCard(island.page));
    }));
    this.render();
    await Promise.all([...Object.values(ISLANDS).map((i) => i.page), ...this.sightings().map((s) => s.address)].map((a) => this.check(a)));
    this.render();
  }

  /** Run the site check once per address per visit. It reads public files only. */
  async check(address) {
    if (this.checks.has(address)) return this.checks.get(address);
    this.checks.set(address, null);
    const result = await verifySite(address).catch(() => null);
    this.checks.set(address, result);
    return result;
  }

  /** Pic's newest check of a site from his free time, if he has checked it. */
  picCheck(address) {
    const list = (this.page.siteChecks || []).filter((c) => c && c.address === address);
    return list.sort((a, b) => String(b.checked_at).localeCompare(String(a.checked_at)))[0] || null;
  }

  async chart(address) {
    const out = this.dialog.querySelector("#chart-result");
    out.textContent = "Reading its agent card…";
    const result = await readAgentCard(String(address || "").trim());
    if (!result.ok) {
      out.textContent = result.reason;
      return;
    }
    const list = this.sightings().filter((s) => s.address !== result.card.address);
    list.unshift({ ...result.card, at: new Date().toISOString() });
    try {
      localStorage.setItem(SIGHTINGS_KEY, JSON.stringify(list.slice(0, MAX_SIGHTINGS)));
    } catch {
      // Storage full or off: the sighting shows for this visit only.
    }
    out.textContent = `Charted ${result.card.brand}. It's in your sightings below. Pic peeked at it too, and might get an idea from it next time he thinks.`;
    this.page.instinct?.(`Pic peeked at ${result.card.brand}'s agent card over your shoulder.`);
    this.render(result.card);
    const check = await this.check(result.card.address);
    this.render(result.card);
    this.page.emit?.("site-checked", { brand: result.card.brand, stamp: check ? stampFor(check).label : null });
  }

  render(extra) {
    const trips = this.page.state.trips || [];
    this.drawChart(trips);
    const list = this.dialog.querySelector("#atlas-cards");
    list.textContent = "";
    for (const island of Object.values(ISLANDS)) {
      const mine = trips.filter((t) => t.island === island.id);
      const souvenirs = mine.map((t) => t.souvenir).filter(Boolean);
      list.append(this.cardEl({
        title: island.name,
        ink: island.ink,
        sub: `Kept by ${island.keeper}`,
        about: island.about,
        result: this.cards.get(island.id),
        link: island.page,
        address: island.page,
        footer: souvenirs.length
          ? `Pic has visited ${souvenirs.length} time${souvenirs.length === 1 ? "" : "s"}. Souvenirs: ${[...new Set(souvenirs)].join(", ")}.`
          : "Pic hasn't been here yet.",
      }));
    }
    const sightings = this.sightings();
    if (extra && !sightings.some((s) => s.address === extra.address)) sightings.unshift(extra);
    const sl = this.dialog.querySelector("#atlas-sightings");
    sl.textContent = "";
    for (const card of sightings) {
      sl.append(this.cardEl({ title: card.brand, ink: "#8a7f86", sub: card.host, about: card.description, result: { ok: true, card }, link: card.address, address: card.address, footer: "Seen from the cove. Pic only visits his neighbor islands." }));
    }
    sl.hidden = !sightings.length;
    this.renderExplored();
  }

  /** Sites Pic read while exploring the community list, newest first. */
  renderExplored() {
    const box = this.dialog.querySelector("#atlas-explored-box");
    const ul = this.dialog.querySelector("#atlas-explored");
    if (!box || !ul) return;
    const explored = [...(this.page.state.explored || [])].reverse();
    box.hidden = !explored.length;
    ul.textContent = "";
    for (const e of explored) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = e.url;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = e.name;
      const meta = document.createElement("span");
      meta.className = "hint";
      const day = new Date(e.at).toLocaleDateString([], { month: "short", day: "numeric" });
      meta.textContent = ` · ${day} · ${e.ok ? "agent card read" : "agent card didn't load"}${e.sparked ? ` · got him into ${e.sparked}` : ""}`;
      li.append(a, meta);
      ul.append(li);
    }
  }

  cardEl({ title, ink, sub, about, result, link, address, footer }) {
    const li = document.createElement("li");
    li.className = "atlas-card";
    li.style.setProperty("--card-ink", ink);
    const h = document.createElement("h3");
    const a = document.createElement("a");
    a.href = link;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = `${title} ↗`;
    h.append(a);
    const p1 = document.createElement("p");
    p1.className = "atlas-sub";
    p1.textContent = sub;
    const p2 = document.createElement("p");
    p2.textContent = about || "";
    li.append(h, p1, p2);
    const facts = document.createElement("p");
    facts.className = "atlas-facts";
    if (!result) facts.textContent = "Reading its agent card…";
    else if (!result.ok) facts.textContent = `Agent card: ${result.reason}`;
    else {
      const c = result.card;
      facts.textContent = `Agent card: network ${c.network}, front agent ${c.frontMan || "?"}, ${c.actions} website action${c.actions === 1 ? "" : "s"}, peer policy ${c.peerMode}.`;
      if (c.samples.length) {
        const q = document.createElement("p");
        q.className = "atlas-samples";
        q.textContent = `Ask it: “${c.samples.join("” · “")}”`;
        li.append(facts, q);
        facts.dataset.done = "1";
      }
    }
    if (!facts.dataset.done) li.append(facts);
    if (address) li.append(this.stampEl(address));
    const f = document.createElement("p");
    f.className = "atlas-footer";
    f.textContent = footer;
    li.append(f);
    return li;
  }

  /** The site check stamp: this visit's check, or else Pic's last one from his free time. */
  stampEl(address) {
    const p = document.createElement("p");
    p.className = "atlas-check";
    const live = this.checks.get(address);
    const pic = this.picCheck(address);
    if (live === null || (live === undefined && !pic)) {
      p.textContent = "Checking the site…";
      return p;
    }
    const result = live || pic;
    const stamp = document.createElement("span");
    const { label, tone } = stampFor(result);
    stamp.className = `atlas-stamp ${tone}`;
    stamp.textContent = label;
    const note = document.createElement("span");
    const when = live ? "Checked just now" : `Pic checked it ${new Date(result.checked_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
    note.textContent = ` ${when}: ${result.note}`;
    p.append(stamp, note);
    if (live && pic && pic.ok !== live.ok) p.title = `Pic's last check said: ${pic.note}`;
    return p;
  }

  /** The chart: the cove at the bottom, routes out to each island, bold once traveled. */
  drawChart(trips) {
    const svg = this.dialog.querySelector("#atlas-chart");
    svg.textContent = "";
    const el = (name, attrs, text) => {
      const n = document.createElementNS(SVG, name);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      if (text) n.textContent = text;
      svg.append(n);
      return n;
    };
    el("rect", { x: 0, y: 0, width: 600, height: 300, fill: "#bfe3dc" });
    for (let i = 0; i < 7; i++) el("path", { d: `M${20 + i * 85} ${40 + (i % 3) * 70} q10 -6 20 0 t20 0`, stroke: "#8cc9be", "stroke-width": 3, fill: "none" });
    // The cove: a horseshoe of land at the bottom.
    el("path", { d: "M180 300 C180 210 240 200 300 200 C360 200 420 210 420 300 Z", fill: "#f2d49b", stroke: "#2c3557", "stroke-width": 3 });
    el("path", { d: "M215 300 C215 240 260 232 300 232 C340 232 385 240 385 300 Z", fill: "#7fc8bd", stroke: "#2c3557", "stroke-width": 2 });
    el("text", { x: 300, y: 285, "text-anchor": "middle", "font-size": 15, "font-weight": 700, fill: "#2c3557" }, "Pic's Cove");
    const spots = { 0: [490, 105], 1: [300, 80], 2: [110, 105] };
    for (const island of Object.values(ISLANDS)) {
      const [x, y] = spots[island.buoy] || [300, 60];
      const visits = trips.filter((t) => t.island === island.id && t.souvenir).length;
      el("path", {
        d: `M300 205 Q${(300 + x) / 2 + (x === 300 ? 40 : 0)} ${(205 + y) / 2 + 20} ${x} ${y + 22}`,
        fill: "none", stroke: visits ? "#2c3557" : "#5b6380", "stroke-width": visits ? 3.5 : 2, "stroke-dasharray": visits ? "10 6" : "3 7", opacity: visits ? 1 : 0.7,
      });
      el("ellipse", { cx: x, cy: y, rx: 44, ry: 22, fill: "#f2d49b", stroke: "#2c3557", "stroke-width": 3 });
      el("ellipse", { cx: x, cy: y - 5, rx: 28, ry: 12, fill: "#7fb685" });
      el("circle", { cx: x + 34, cy: y - 16, r: 8, fill: island.ink, stroke: "#2c3557", "stroke-width": 2 });
      el("text", { x, y: y - 30, "text-anchor": "middle", "font-size": 14, "font-weight": 700, fill: "#2c3557" }, island.name);
      if (visits) {
        const stamp = el("g", { transform: `translate(${x + 14} ${y + 44}) rotate(-10)` });
        const r = document.createElementNS(SVG, "rect");
        for (const [k, v] of Object.entries({ x: 0, y: -12, width: 70, height: 20, rx: 4, fill: "#fbf0dc", stroke: "#ef5b77", "stroke-width": 2 })) r.setAttribute(k, v);
        const t = document.createElementNS(SVG, "text");
        for (const [k, v] of Object.entries({ x: 35, y: 3, "text-anchor": "middle", "font-size": 11, "font-weight": 800, fill: "#ef5b77" })) t.setAttribute(k, v);
        t.textContent = `VISITED ×${visits}`;
        stamp.append(r, t);
      }
    }
    el("text", { x: 590, y: 20, "text-anchor": "end", "font-size": 11, fill: "#2c3557" }, "Not to scale. Each island is its own website.");
  }
}
