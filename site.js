// Mounts Pic's agent network in the page. index.html loads it with
//   <script type="module" src="site.js"></script>
// The runtime fills the data-ns-slot elements inside #agent-app.
// Pic has no actions that cannot be undone, so the runtime's own confirmation dialog
// (for anything unexpected) and consent card (before contacting another site) are kept.

/** Boots the browser runtime in the chat panel. */
export class AssistantMount {
  /** Pic's first chat message once the visitor has a key. */
  static GREETING = "Hi, I'm Pic! I'm a seal, and I'm also an AI agent. Ask me to do something, and under my answer you can see how I worked it out.";

  /** Ollama's OpenAI-compatible address on this computer. Fixed, so a link cannot pick it. */
  static OLLAMA_URL = "http://127.0.0.1:11434/v1";
  static OLLAMA_DEFAULT_MODEL = "gemma4:e4b";

  /** The context window Pic needs. Ollama's default on most laptops (4k) is too small. */
  static OLLAMA_CONTEXT = 16384;

  /** The name of Pic's copy of an Ollama model: "gemma4:e4b" -> "pic-gemma4-e4b". */
  static picModelName(name) {
    return `pic-${name.replace(/[:/]/g, "-")}`;
  }

  /**
   * Local test mode only: make sure Ollama has a copy of the chosen model with a context
   * window big enough for Pic (the same model, with num_ctx set; it takes no extra disk),
   * and use that copy. Ollama answers pages served from localhost, so this needs no
   * terminal step. If it can't, Pic uses the model as it is and the status says why.
   *
   * :return: {model, note} The model to use, and a note for the status line, or "".
   */
  static async prepareOllama(model) {
    const api = AssistantMount.OLLAMA_URL.replace(/\/v1$/, "");
    if (/^(pic-|fake)/.test(model)) return { model, note: "" };
    let ids = [];
    try {
      ids = (await (await fetch(`${api}/v1/models`)).json()).data.map((m) => m.id);
    } catch {
      return { model, note: `Ollama isn't answering at ${api}. Start the Ollama app, then reload.` };
    }
    // Use names exactly as Ollama lists them: an untagged name comes back as "name:latest",
    // and the chat refuses a model the server doesn't list under that exact name.
    const listed = (name) => ids.find((id) => id === name || id === `${name}:latest`);
    const base = listed(model);
    if (!base) {
      return { model, note: `${model} isn't in Ollama yet. In a terminal run: ollama pull ${model}, then reload.` };
    }
    const copy = AssistantMount.picModelName(model);
    if (listed(copy)) return { model: listed(copy), note: "" };
    try {
      const res = await fetch(`${api}/api/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: copy, from: base, parameters: { num_ctx: AssistantMount.OLLAMA_CONTEXT }, stream: false }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { model: `${copy}:latest`, note: "" };
    } catch (error) {
      return { model: base, note: `Couldn't give ${model} a bigger memory (${error.message}), so Pic may stall. In the Ollama app's settings, set Context length to 16k or more.` };
    }
  }

  /**
   * Local development only: open http://localhost:8080/?llm=ollama (optionally
   * &ollama_model=qwen3:8b) to run Pic on a model in Ollama on this computer, with no key.
   * Works only when the site itself is served from this computer, and never changes the
   * visitor's saved settings. On any other host this returns {}.
   *
   * :return: Extra boot options, or {}.
   */
  static localModelSetup() {
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
    const params = new URLSearchParams(location.search);
    // Pic's brain job (tools/brain/run.mjs) drives a headless browser on its own runner
    // and hands over its model settings before any page script runs. Never on a real host.
    const brain = loopback && params.get("llm") === "brain" ? globalThis.__PIC_BRAIN__ : null;
    if (brain && typeof brain.key === "string" && typeof brain.router === "string") {
      return { byokKey: brain.key, router: brain.router, model: typeof brain.model === "string" ? brain.model : undefined };
    }
    if (!loopback || params.get("llm") !== "ollama") {
      return {};
    }
    const asked = params.get("ollama_model") || "";
    const model = /^[\w.:\-\/]{1,80}$/.test(asked) ? asked : AssistantMount.OLLAMA_DEFAULT_MODEL;
    return { byokKey: "ollama", router: AssistantMount.OLLAMA_URL, model };
  }

  /** The model Otari's sign-in used to pick. Its provider refuses Otari keys by default. */
  static OTARI_OLD_MODEL = "alibaba/qwen3.8-flash";

  /** Pic's own model (pic_the_seal.hocon), which Otari keys can use. */
  static OTARI_MODEL = "openai/gpt-oss-120b";

  /**
   * Make "Connect with Otari" use Pic's model, and move setups saved with the old one
   * over to it. With the old model every turn failed with "All upstream providers failed",
   * because that model's provider needs data sharing that Otari keys don't allow by default.
   */
  static async useWorkingOtariModel() {
    const { OtariConnect } = await import("./runtime/otari-connect.js");
    OtariConnect.MODEL = AssistantMount.OTARI_MODEL;
    const byok = await import("./runtime/byok.js");
    const store = byok.loadByokStore();
    for (const profile of store.profiles) {
      if (profile.model === AssistantMount.OTARI_OLD_MODEL) {
        byok.upsertByokProfile({ ...profile, model: AssistantMount.OTARI_MODEL }, { select: profile.id === store.selectedId });
      }
    }
    try {
      if (sessionStorage.getItem("nsweb-byok-model") === AssistantMount.OTARI_OLD_MODEL) {
        sessionStorage.setItem("nsweb-byok-model", AssistantMount.OTARI_MODEL);
      }
    } catch {}
  }

  /**
   * Say what an AI provider error means, in words a visitor can act on.
   *
   * :param error: The error text from the runtime, like 'LLM HTTP 502: {"detail":...}'.
   * :return: A short explanation, or "" when there is nothing better to say.
   */
  static friendlyError(error) {
    const why = String(error || "");
    // Pic's free chat (free-chat/) writes its refusals for visitors, so show them as they are.
    if (/Pic's free chat|Free chats are limited/i.test(why)) return why.replace(/^⚠️\s*/, "").replace(/^Error:\s*/, "");
    if (/third.party|data.sharing/i.test(why)) return "Pic's AI provider won't serve this model with your key's data settings. Open ⚙ AI model settings and pick another model.";
    if (/HTTP 401|HTTP 403|invalid.*key|unauthori[sz]ed/i.test(why)) return "The AI provider didn't accept your key. Open ⚙ AI model settings and check the key, or connect again.";
    if (/HTTP 402|credit|balance|quota|limit/i.test(why)) return "Your AI key has run out of credit or hit its spending limit. You can raise the limit with your provider, then try again.";
    if (/HTTP 404|model.*not found|unknown model/i.test(why)) return "The AI provider doesn't offer the model in your settings. Open ⚙ AI model settings and pick another one.";
    if (/HTTP 429|rate/i.test(why)) return "Pic's AI provider says too many requests came in at once. Wait a minute, then try again.";
    if (/HTTP 5\d\d|upstream|overloaded|timed? ?out|Failed to fetch|NetworkError/i.test(why)) return "Pic's AI provider couldn't answer just now. That's usually a short hiccup on their side, so try again in a minute.";
    return "";
  }

  /** Swap raw provider errors in the chat for a friendly line, keeping the details one click away. */
  static softenChatErrors() {
    const msgs = document.querySelector("#ns-msgs");
    if (!msgs) return;
    const soften = (el) => {
      if (!el.classList?.contains("ns-msg") || el.dataset.softened) return;
      const raw = el.textContent || "";
      if (!raw.startsWith("⚠️")) return;
      const friendly = AssistantMount.friendlyError(raw);
      if (!friendly) return;
      el.dataset.softened = "1";
      el.textContent = friendly;
      // The free chat's own refusals are already the whole story.
      if (friendly === raw.replace(/^⚠️\s*/, "").replace(/^Error:\s*/, "")) return;
      const more = document.createElement("details");
      more.className = "error-details";
      const summary = document.createElement("summary");
      summary.textContent = "Details";
      const code = document.createElement("code");
      code.textContent = raw.replace(/^⚠️\s*/, "");
      more.append(summary, code);
      el.append(more);
    };
    new MutationObserver((records) => records.forEach((r) => r.addedNodes.forEach(soften))).observe(msgs, { childList: true });
  }

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      await AssistantMount.useWorkingOtariModel().catch((error) => console.warn("Could not update the Otari model", error));
      const local = AssistantMount.localModelSetup();
      let localNote = "";
      if (local.byokKey === "ollama") {
        status.textContent = "Getting Pic's local model ready in Ollama…";
        const ready = await AssistantMount.prepareOllama(local.model);
        local.model = ready.model;
        localNote = ready.note;
      }
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
        ...local,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.softenChatErrors();
      // "How Pic thinks" follows the runtime's trace of model steps and tool calls.
      AssistantMount.watch(booted.trace, status, local.model || "");
      if (local.byokKey) AssistantMount.hideKeySettings(local);
      try {
        const { App } = await import("./js/app.js");
        App.page.attachBrain(booted.trace);
        App.page.hud?.attachChat(booted.trace);
        AssistantMount.useVisitorName(booted.engine, App.page);
      } catch (error) {
        console.warn("How Pic thinks is not available", error);
      }
      const engine = booted.engine;
      const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
      // Only say something above the chat when the visitor needs to know it.
      status.textContent = local.byokKey && local.byokKey !== "ollama"
        ? "Brain job mode: Pic is having free time on his own."
        : local.model
        ? localNote || `Local test mode: Pic thinks with ${local.model} in Ollama on this computer. Replies can be slow.`
        : needsKey
          ? "To chat with Pic, add your AI provider key in AI model settings below. You can still watch him, toss him fish and read his journal without one."
          : "";
      AssistantMount.local = local;
      AssistantMount.privacyNote(engine, local);
      document.body.classList.toggle("needs-key", needsKey);
      if (!needsKey) {
        AssistantMount.greet();
      }
      return engine;
    } catch (error) {
      // The cove keeps working without the chat.
      status.textContent = "Pic's chat could not load. You can still watch him and toss him fish.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /**
   * One short line under the chat that says where messages go, true for the setup in use.
   * The free chat goes through Pic's own server (free-chat/) to its AI provider; a
   * visitor's own key goes straight to their provider; local mode stays on this computer.
   */
  static privacyNote(engine, local = {}) {
    const note = document.querySelector(".assistant-note");
    if (!note) return;
    const own = engine.byokKey && engine.byokKey !== "demo";
    const where = local.byokKey === "ollama"
      ? "Messages stay on this computer, in Ollama."
      : own
        ? "Your messages go to the AI provider in your settings."
        : engine.publisherFundedLLM
          ? "Free chat goes to an AI model through this site's server."
          : "Your messages go to an AI model.";
    note.textContent = `${where} Please don't share personal details.`;
  }

  /**
   * Keep the status line honest while Pic thinks, so a slow or stuck model never looks
   * like nothing is happening: elapsed time per step, a hint when a step takes very long,
   * and the error when a turn fails.
   *
   * :param trace: The runtime's trace bus.
   * :param status: The status element.
   * :param localModel: The Ollama model name in local test mode, else "".
   */
  static watch(trace, status, localModel) {
    let idle = status.textContent;
    let run = null; // {started, steps, stepStarted, lastActivity}
    const secs = (ms) => Math.round(ms / 1000);
    const show = (text, cls = "") => {
      status.textContent = text;
      status.className = cls;
    };
    trace.addEventListener("event", (e) => {
      const ev = e.detail;
      const now = Date.now();
      if (ev.kind === "run" && ev.phase === "start") {
        if (!status.className && !status.textContent.startsWith("Pic is thinking")) idle = status.textContent;
        run = { started: now, steps: 0, stepStarted: now, lastActivity: now };
        // The visitor may have added or removed a key since the last turn.
        if (AssistantMount.engine) AssistantMount.privacyNote(AssistantMount.engine, AssistantMount.local);
      }
      if (!run) return;
      run.lastActivity = now;
      if (ev.kind === "model_call" && ev.phase === "start") {
        run.steps += 1;
        run.stepStarted = now;
      }
      if (ev.kind === "run" && ev.phase === "end") {
        const failed = ev.status === "error";
        run = null;
        if (failed) show(AssistantMount.friendlyError(ev.error) || `Pic's last turn stopped with an error: ${String(ev.error || "unknown").slice(0, 220)}`, "status-error");
        else show(idle);
      }
    });
    setInterval(() => {
      if (!run) return;
      const now = Date.now();
      const quiet = now - run.lastActivity;
      const step = now - run.stepStarted;
      const slowAfter = localModel ? 150_000 : 90_000;
      if (quiet > slowAfter) {
        show(localModel
          ? `Still no answer from ${localModel} after ${secs(quiet)} s. It may be out of memory, or its context window may be too small for Pic. Run "npm run dev:ollama" and open the link it prints, or press New chat to stop.`
          : `This step has taken ${secs(quiet)} s, which is unusually long. The AI provider may be busy. You can wait, or press New chat to stop.`, "status-warn");
      } else if (localModel) {
        show(`Pic is thinking with ${localModel}: step ${run.steps}, ${secs(step)} s. On a laptop each step can take a minute.`);
      } else if (status.className) {
        // The chat shows what Pic is doing; this line is only for slow steps and errors.
        show(idle);
      }
    }, 1000);
  }

  /**
   * In local test mode (Ollama) or the brain job, the model is set by the address, so the
   * key settings only confuse. Hide them and say what is in use instead.
   */
  static hideKeySettings(local) {
    const app = document.querySelector("#agent-app");
    const slot = app?.querySelector('[data-ns-slot="settings"]');
    if (!slot) return;
    app.classList.add("local-llm");
    const note = document.createElement("p");
    note.className = "local-llm-note";
    note.textContent = local.byokKey === "ollama"
      ? `AI model: ${local.model} in Ollama on this computer. No key needed. To use a cloud provider and key instead, open the page without ?llm=ollama.`
      : "AI model: set by Pic's brain job.";
    slot.after(note);
  }

  /**
   * When the visitor has named Pic, tell the chat agent, so he introduces himself and
   * talks about himself by that name. Reads the name on every turn, so a rename applies
   * to the next message. Only this page's own agent spec changes, not the shared file.
   */
  static useVisitorName(engine, page) {
    const network = engine?.top?.network;
    if (!network?.getAgentSpec) return;
    const front = network.findFrontMan();
    const original = network.getAgentSpec.bind(network);
    network.getAgentSpec = (name) => {
      const spec = original(name);
      if (name !== front || !spec || !page.state.name) return spec;
      const n = page.state.name;
      return { ...spec, instructions: `${spec.instructions || ""}\n\nThis visitor named you ${n}. Call yourself ${n}, never Pic, when you talk with them (for example "Hi, I'm ${n}"). Everything else about you stays the same.` };
    };
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
