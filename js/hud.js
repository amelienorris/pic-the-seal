// The page's own controls around the 3D view: Pic's status and mood, tossing a fish,
// the journal and buildings list, the camera and the chat panel.
import { ISLANDS } from "./world/islands.js";
import { STAGES, stageOf, activeInterests } from "./interests.js";
import { drawingSvg } from "./sketch.js";

const SPARK_LABEL = { random: "Stumbled on it", visitor: "A visitor's word", island: "An island trip", site: "An agentic site he found", pic: "His own idea" };
const when = (iso) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });

const MOODS = [
  ["hunger", "Hunger"],
  ["curiosity", "Curiosity"],
  ["energy", "Energy"],
  ["contentment", "Happiness"],
];

const FREE_TIME_PROMPT = "You have some free time. Decide for yourself what you'd like to do right now, based on your mood and favorite things. You could explore, build something new, do a trick, or write in your journal. Then tell me what you did.";

export class Hud {
  constructor(page) {
    this.page = page;
    this.status = document.querySelector("#pic-status");
    this.bars = new Map();
    const moodBox = document.querySelector("#pic-mood");
    for (const [key, label] of MOODS) {
      const row = document.createElement("div");
      row.className = "mood-row";
      row.innerHTML = `<span class="mood-label"></span><span class="mood-bar"><span class="mood-fill"></span></span>`;
      row.querySelector(".mood-label").textContent = label;
      row.querySelector(".mood-bar").setAttribute("role", "meter");
      row.querySelector(".mood-bar").setAttribute("aria-label", label);
      row.querySelector(".mood-bar").setAttribute("aria-valuemin", "0");
      row.querySelector(".mood-bar").setAttribute("aria-valuemax", "10");
      row.dataset.mood = key;
      moodBox.append(row);
      this.bars.set(key, row);
    }

    this.bindFish();
    this.bindJournal();
    this.bindCamera();
    this.bindChat();
    this.bindMind();
    page.onChange(() => this.render());
    setInterval(() => this.renderStatus(), 500);
    this.render();
  }

  render() {
    const st = this.page.getState();
    for (const [key, row] of this.bars) {
      const v = st.pic.mood[key];
      row.querySelector(".mood-fill").style.width = `${v * 10}%`;
      row.querySelector(".mood-bar").setAttribute("aria-valuenow", String(v));
    }
    this.renderStatus();
    this.renderInto();
    if (document.querySelector("#journal-dialog")?.open) this.renderJournal();
  }

  /** "Into: trains · sea glass" under Pic's status. Opens the journal at his interests. */
  renderInto() {
    const btn = document.querySelector("#pic-into");
    if (!btn) return;
    const active = activeInterests(this.page.state.interests);
    btn.hidden = !active.length;
    const text = `Into: ${active.map((i) => i.topic).join(" · ")}`;
    if (btn.textContent !== text) btn.textContent = text;
    btn.setAttribute("aria-label", `Pic is into ${active.map((i) => i.topic).join(", ")}. Open his journal.`);
  }

  renderStatus() {
    const s = this.page.world.status();
    const text = `Pic is ${s.doing}.`;
    if (this.status.textContent !== text) this.status.textContent = text;
  }

  bindFish() {
    const dialog = document.querySelector("#fish-dialog");
    const form = dialog.querySelector("form");
    document.querySelector("#btn-fish").addEventListener("click", () => {
      form.reset();
      dialog.showModal();
    });
    dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const result = this.page.feedFish(String(data.get("kind")), String(data.get("note") || ""));
      if (!result.ok) {
        form.querySelector(".form-error").textContent = result.reason;
        return;
      }
      dialog.close();
    });
  }

  bindJournal() {
    const dialog = document.querySelector("#journal-dialog");
    document.querySelector("#btn-journal").addEventListener("click", () => {
      this.renderJournal();
      dialog.showModal();
    });
    document.querySelector("#pic-into")?.addEventListener("click", () => {
      this.renderJournal();
      dialog.showModal();
    });
    dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  }

  renderInterests() {
    const st = this.page.state;
    const list = document.querySelector("#interest-list");
    if (!list) return;
    list.textContent = "";
    const active = activeInterests(st.interests);
    if (!active.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "Nothing special yet. When Pic is curious he stumbles onto things, and some of them stick.";
      list.append(li);
    }
    for (const i of active) {
      const stage = stageOf(i.points);
      const li = document.createElement("li");
      li.className = "interest";
      const head = document.createElement("p");
      head.className = "interest-head";
      const name = document.createElement("b");
      name.textContent = i.topic;
      const stamp = document.createElement("span");
      stamp.className = `stage stage-${stage.id}`;
      stamp.textContent = stage.name;
      head.append(name, " ", stamp);
      const track = document.createElement("ol");
      track.className = "stage-track";
      track.setAttribute("aria-label", `Stage ${STAGES.indexOf(stage) + 1} of ${STAGES.length}: ${stage.name}`);
      for (const s of STAGES) {
        const dot = document.createElement("li");
        dot.className = s.min <= i.points ? "reached" : "";
        dot.title = s.name;
        track.append(dot);
      }
      const how = document.createElement("p");
      how.className = "entry-meta";
      how.append(`${SPARK_LABEL[i.spark?.kind] || "Started"} · since ${when(i.started_at)}`);
      if (i.spark?.text) how.append(`: ${i.spark.text}`);
      if (i.spark?.site) {
        how.append(" (");
        const a = document.createElement("a");
        a.href = i.spark.site.url;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = i.spark.site.name;
        how.append(a, ")");
      }
      li.append(head, track, how);
      const notes = (i.notes || []).slice(-3).reverse();
      if (notes.length) {
        const ul = document.createElement("ul");
        ul.className = "interest-notes";
        for (const n of notes) {
          const nli = document.createElement("li");
          nli.textContent = n.text;
          ul.append(nli);
        }
        li.append(ul);
      }
      list.append(li);
    }
    const past = (st.interests || []).filter((i) => i.status !== "active");
    const pp = document.querySelector("#past-phases");
    pp.hidden = !past.length;
    pp.textContent = past.length ? `Past phases: ${past.map((i) => i.topic).join(", ")}.` : "";
  }

  renderSketchbook() {
    const st = this.page.state;
    const list = document.querySelector("#sketch-list");
    if (!list) return;
    list.textContent = "";
    const drawings = [...(st.drawings || [])].reverse();
    if (!drawings.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "No drawings yet. Once Pic is reading up on something, he starts sketching it.";
      list.append(li);
    }
    const topic = (id) => (st.interests || []).find((i) => i.id === id)?.topic;
    for (const d of drawings) {
      const li = document.createElement("li");
      li.className = "sketch";
      li.append(drawingSvg(d, st.stamps, `${d.title}, a drawing by Pic`));
      const cap = document.createElement("p");
      cap.className = "sketch-title";
      cap.textContent = d.title;
      const meta = document.createElement("p");
      meta.className = "entry-meta";
      meta.textContent = [when(d.at), topic(d.interest), d.note].filter(Boolean).join(" · ");
      li.append(cap, meta);
      if (d.price) {
        const sold = (st.sold || []).includes(d.id);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "small";
        btn.disabled = sold;
        btn.textContent = sold ? "Yours! Traded" : `Buy for ${d.price}`;
        btn.addEventListener("click", () => {
          this.page.buyDrawing(d.id);
          this.renderJournal();
        });
        li.append(btn);
      }
      list.append(li);
    }
    const box = document.querySelector("#stamp-box");
    const slist = document.querySelector("#stamp-list");
    box.hidden = !(st.stamps || []).length;
    slist.textContent = "";
    for (const s of st.stamps || []) {
      const li = document.createElement("li");
      li.className = "stamp";
      li.append(drawingSvg({ title: s.name, marks: s.marks }, [], `Pic's ${s.name} stamp`));
      const cap = document.createElement("span");
      cap.textContent = s.name;
      li.append(cap);
      slist.append(li);
    }
  }

  renderJournal() {
    this.renderInterests();
    this.renderSketchbook();
    const st = this.page.state;
    const list = document.querySelector("#journal-list");
    list.textContent = "";
    const entries = [...st.journal].reverse();
    if (!entries.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "No entries yet. Chat with Pic, or give him free time, and he'll start writing.";
      list.append(li);
    }
    for (const j of entries) {
      const li = document.createElement("li");
      const meta = document.createElement("p");
      meta.className = "entry-meta";
      meta.textContent = `${new Date(j.at).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · ${j.island ? `trip to ${ISLANDS[j.island]?.name || j.island.replace(/_/g, " ")}` : j.place.replace(/_/g, " ")}${j.souvenir ? ` · souvenir: ${j.souvenir}` : ""}`;
      const body = document.createElement("p");
      body.textContent = j.text;
      li.append(meta, body);
      list.append(li);
    }
    const blist = document.querySelector("#building-list");
    blist.textContent = "";
    if (!st.buildings.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "Pic hasn't built anything yet. Ask him to build something!";
      blist.append(li);
    }
    for (const b of st.buildings) {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = `${b.design.name} (${b.design.lot.replace(/_/g, " ")})${b.design.note ? `: ${b.design.note}` : ""}`;
      const del = document.createElement("button");
      del.type = "button";
      del.className = "small";
      del.textContent = "Take down";
      del.addEventListener("click", () => {
        this.page.removeBuilding(b.id);
        this.renderJournal();
      });
      li.append(name, del);
      blist.append(li);
    }
  }

  bindCamera() {
    const world = this.page.world;
    document.querySelector("#btn-zoom-in")?.addEventListener("click", () => world.zoom(0.7));
    document.querySelector("#btn-zoom-out")?.addEventListener("click", () => world.zoom(1.4));
    document.querySelector("#btn-recenter")?.addEventListener("click", () => {
      document.querySelector("#btn-follow").setAttribute("aria-pressed", "false");
      world.follow = false;
      world.lookAtCove();
    });
    const hint = document.querySelector(".map-hint");
    world.opts.onCameraMove = () => hint?.classList.add("used");
    world.opts.onFollowChange = (on) => document.querySelector("#btn-follow").setAttribute("aria-pressed", String(on));
    const btn = document.querySelector("#btn-follow");
    btn.addEventListener("click", () => {
      const on = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", String(on));
      this.page.world.setFollow(on);
    });
  }

  bindMind() {
    const panel = document.querySelector("#mind");
    const toggle = document.querySelector("#btn-mind");
    if (!panel || !toggle) return;
    const setOpen = (open) => {
      panel.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", String(open));
      document.body.classList.toggle("mind-open", open);
    };
    toggle.addEventListener("click", () => setOpen(!panel.classList.contains("open")));
    panel.querySelector("[data-close]").addEventListener("click", () => setOpen(false));
    // Escape closes the panel when focus is inside it, and hands focus back to its button.
    panel.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { setOpen(false); toggle.focus(); }
    });
    if (new URLSearchParams(location.search).get("mind") === "1") setOpen(true);
  }

  bindChat() {
    const panel = document.querySelector("#assistant");
    const toggle = document.querySelector("#btn-chat");
    const setOpen = (open) => {
      panel.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", String(open));
      const wide = window.innerWidth > 900;
      this.page.world.setRightInset(open && wide ? panel.offsetWidth + 12 : 0);
    };
    window.addEventListener("resize", () => setOpen(panel.classList.contains("open")));
    toggle.addEventListener("click", () => setOpen(!panel.classList.contains("open")));
    panel.querySelector("[data-close]").addEventListener("click", () => setOpen(false));
    setOpen(window.innerWidth > 900);

    document.querySelector("#btn-free").addEventListener("click", () => {
      setOpen(true);
      const input = document.querySelector("#ns-input");
      const send = document.querySelector("#ns-send");
      if (!input || !send) {
        this.page.world.say("My thinking cap isn't on yet...");
        return;
      }
      input.value = FREE_TIME_PROMPT;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      send.click();
    });
  }
}
