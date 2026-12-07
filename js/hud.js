// The page's own controls around the 3D view: Pic's status and mood, tossing a fish,
// the journal and buildings list, the camera and the chat panel.
import { ISLANDS } from "./world/islands.js";
import { makeCoveCode, readCoveCode } from "./cove-code.js";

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
    this.bindYourPic();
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
    this.renderName();
    if (document.querySelector("#journal-dialog")?.open) this.renderJournal();
  }

  renderStatus() {
    const s = this.page.world.status();
    const text = `${this.page.name} is ${s.doing}.`;
    if (this.status.textContent !== text) this.status.textContent = text;
  }

  /** Show the visitor's name for Pic in the title. */
  renderName() {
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
    dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  }

  renderJournal() {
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
