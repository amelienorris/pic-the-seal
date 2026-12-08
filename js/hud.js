// The page's own controls around the 3D view: Pic's status and mood, tossing a fish,
// the journal and buildings list, the camera and the chat panel.
import { ISLANDS } from "./world/islands.js";
import { makeCoveCode, readCoveCode } from "./cove-code.js";
import { NameLabels } from "./naming.js";
import { STAGES, stageOf, activeInterests } from "./interests.js";
import { drawingSvg } from "./sketch.js";
import { Welcome } from "./welcome.js";
import { ChatTrail, watchStatusLine } from "./trail.js";

const SPARK_LABEL = { random: "Stumbled on it", visitor: "A visitor's word", island: "An island trip", site: "An agentic site he found", pic: "His own idea" };
const when = (iso) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });

const MOODS = [
  ["hunger", "Hunger"],
  ["curiosity", "Curiosity"],
  ["energy", "Energy"],
  ["contentment", "Happiness"],
];

/**
 * Pic's mood in a few words, for the one-line status on the top card: the one or two
 * feelings furthest from "fine", or "calm" when nothing stands out.
 *
 * :param mood: {hunger, curiosity, energy, contentment}, each 0 to 10.
 * :return: Like "hungry and curious".
 */
export function moodWords(mood = {}) {
  const v = (k) => (Number.isFinite(mood[k]) ? mood[k] : 5);
  const feelings = [
    [v("hunger") - 5, v("hunger") >= 7 ? "hungry" : ""],
    [v("curiosity") - 5, v("curiosity") >= 7 ? "curious" : ""],
    [Math.abs(v("energy") - 5), v("energy") <= 3 ? "sleepy" : v("energy") >= 8 ? "full of energy" : ""],
    [Math.abs(v("contentment") - 5), v("contentment") >= 7 ? "happy" : v("contentment") <= 3 ? "a bit glum" : ""],
  ].filter(([, word]) => word).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, word]) => word);
  return feelings.length ? feelings.join(" and ") : "calm";
}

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

    // On phones the zoom buttons sit just under the HUD card, which grows with the
    // interest chip and longer status lines, so track its real height.
    const hudCard = document.querySelector(".hud");
    if (hudCard && typeof ResizeObserver === "function") {
      const place = () => document.documentElement.style.setProperty("--hud-bottom", `${Math.ceil(hudCard.getBoundingClientRect().bottom)}px`);
      new ResizeObserver(place).observe(hudCard);
      place();
    }

    this.bindFish();
    this.bindJournal();
    this.bindCamera();
    this.bindChat();
    this.bindMind();
    this.bindYourPic();
    const welcome = document.querySelector("#welcome");
    if (welcome) this.welcome = new Welcome(welcome, (prompt) => this.ask(prompt));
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
    const line = document.querySelector("#mood-line");
    const words = `Feeling ${moodWords(st.pic.mood)}`;
    if (line && line.textContent !== words) line.textContent = words;
    this.renderStatus();
    this.renderName();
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
    const text = `${this.page.name} is ${s.doing}.`;
    if (this.status.textContent !== text) this.status.textContent = text;
  }

  /** Show the visitor's name for Pic in the title. */
  renderName() {
    // Every "Pic" on the page, including the chat panel, follows the visitor's name.
    if (!this.labels) this.labels = new NameLabels(document.body, () => this.page.name);
    else if (this.labels.lastName !== this.page.name) this.labels.refresh();
    this.labels.lastName = this.page.name;
    const title = this.page.state.name ? `${this.page.state.name}'s Cove` : "Pic's Cove";
    const h1 = document.querySelector(".hud h1");
    if (h1 && h1.textContent !== title) {
      h1.textContent = title;
      h1.dataset.text = title;
      document.title = `${title} · Pic the seal`;
    }
  }

  /** "Your seal": name him, copy or download a cove code, or bring one in. */
  bindYourPic() {
    const dialog = document.querySelector("#pic-dialog");
    const open = document.querySelector("#btn-your-pic");
    if (!dialog || !open) return;
    const nameForm = dialog.querySelector("#name-form");
    const importForm = dialog.querySelector("#import-form");
    const codeStatus = dialog.querySelector("#code-status");
    const confirmBox = importForm.querySelector(".confirm-import");
    const importActions = importForm.querySelector(".import-actions");
    const importError = importForm.querySelector(".form-error");
    let pending = null;
    const resetImport = () => {
      pending = null;
      confirmBox.hidden = true;
      importActions.hidden = false;
      importError.textContent = "";
    };

    open.addEventListener("click", () => {
      nameForm.querySelector("#pic-name").value = this.page.state.name || "";
      nameForm.querySelector(".form-error").textContent = "";
      codeStatus.textContent = "";
      importForm.reset();
      resetImport();
      dialog.showModal();
    });
    dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());

    nameForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = this.page.setName(nameForm.querySelector("#pic-name").value);
      nameForm.querySelector(".form-error").textContent = result.ok ? "" : result.reason;
      if (result.ok) dialog.close();
    });

    const code = async () => {
      this.page.save();
      return makeCoveCode(this.page.state);
    };
    dialog.querySelector("#btn-code-copy").addEventListener("click", async () => {
      try {
        const text = await code();
        await navigator.clipboard.writeText(text);
        codeStatus.textContent = `Copied! The code is ${text.length.toLocaleString()} characters long. Paste it somewhere safe, like a notes app.`;
      } catch {
        codeStatus.textContent = "Couldn't copy here. Use “Download as a file” instead.";
      }
    });
    dialog.querySelector("#btn-code-download").addEventListener("click", async () => {
      const text = await code();
      const slug = (this.page.state.name || "pic").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "pic";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text + "\n"], { type: "text/plain" }));
      a.download = `${slug}-cove-code.txt`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      codeStatus.textContent = "Downloaded. Open that file here on any device to bring him back.";
    });

    const textarea = importForm.querySelector("#cove-code");
    textarea.addEventListener("input", resetImport);
    importForm.querySelector("#cove-file").addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > 300_000) {
        importError.textContent = "That file is too big to be a cove code.";
        return;
      }
      textarea.value = (await file.text()).trim();
      resetImport();
    });
    importForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      resetImport();
      const result = await readCoveCode(textarea.value);
      if (!result.ok) {
        importError.textContent = result.reason;
        return;
      }
      pending = result.state;
      const s = pending;
      confirmBox.querySelector(".warn").innerHTML = "";
      const b = document.createElement("b");
      b.textContent = `This replaces the seal in this browser with ${s.name || "Pic"}`;
      confirmBox.querySelector(".warn").append(
        b,
        ` (${s.journal.length} journal entries, ${s.buildings.length} buildings, ${s.trips.length} trips${result.skipped ? `; ${result.skipped} damaged items will be left out` : ""}). Copy this seal's code first if you want to keep him.`,
      );
      confirmBox.hidden = false;
      importActions.hidden = true;
    });
    confirmBox.querySelector("[data-cancel-import]").addEventListener("click", resetImport);
    confirmBox.querySelector("[data-confirm-import]").addEventListener("click", () => {
      if (!pending) return;
      const result = this.page.replaceState(pending);
      if (!result.ok) {
        importError.textContent = result.reason;
        return;
      }
      location.reload();
    });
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
    /** Open the panel at the newest turn. On phones the chat covers it, so the chat closes. */
    this.openMind = () => {
      if (window.innerWidth <= 900) this.setChatOpen?.(false);
      setOpen(true);
      panel.scrollTop = 0;
      panel.querySelector(".mind-turn")?.scrollIntoView?.({ block: "nearest" });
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
    this.setChatOpen = setOpen;
    window.addEventListener("resize", () => setOpen(panel.classList.contains("open")));
    toggle.addEventListener("click", () => setOpen(!panel.classList.contains("open")));
    panel.querySelector("[data-close]").addEventListener("click", () => setOpen(false));
    setOpen(window.innerWidth > 900);

    document.querySelector("#btn-free").addEventListener("click", () => this.ask(FREE_TIME_PROMPT));
  }

  /**
   * Send a prompt to the chat as if the visitor typed it, opening the chat first. Without
   * a working AI setup it only fills in the box, so the visitor sees what to fix.
   */
  ask(prompt) {
    this.setChatOpen?.(true);
    const input = document.querySelector("#ns-input");
    const send = document.querySelector("#ns-send");
    if (!input || !send) {
      this.page.world.say("My thinking cap isn't on yet...");
      return;
    }
    input.value = prompt;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    if (document.body.classList.contains("needs-key") || send.disabled) {
      input.focus();
      return;
    }
    send.click();
  }

  /**
   * site.js calls this once the chat is up: plain-words status while Pic works, a short
   * trail of what he did under each reply, and starter chips while the chat is empty.
   */
  attachChat(trace) {
    const msgs = document.querySelector("#ns-msgs");
    if (!msgs) return;
    const islands = this.page.islandTools();
    watchStatusLine(msgs, () => this.page.name, [...islands.values()].map((i) => i.name));
    new ChatTrail(msgs, islands, () => this.openMind?.()).attach(trace);
    this.welcome?.watchChat(msgs);
  }
}
