// Mounts Pic's agent network in the page. index.html loads it with
//   <script type="module" src="site.js"></script>
// The runtime fills the data-ns-slot elements inside #agent-app.
// Pic has no actions that cannot be undone, so the runtime's own confirmation dialog
// (for anything unexpected) and consent card (before contacting another site) are kept.

/** Boots the browser runtime in the chat panel. */
export class AssistantMount {
  /** Pic's first chat message once the visitor has a key. */
  static GREETING = "Arf! I'm Pic. Ask me anything about my cove, send me somewhere, toss me a fish, or ask me to build something. I love building.";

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

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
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
      // "How Pic thinks" follows the runtime's trace of model steps and tool calls.
      AssistantMount.watch(booted.trace, status, local.model || "");
      if (local.byokKey) AssistantMount.hideKeySettings(local);
      try {
        const { App } = await import("./js/app.js");
        App.page.attachBrain(booted.trace);
      } catch (error) {
        console.warn("How Pic thinks is not available", error);
      }
      const engine = booted.engine;
      const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
      status.textContent = local.byokKey && local.byokKey !== "ollama"
        ? "Brain job mode: Pic is having free time on his own."
        : local.model
        ? localNote || `Local test mode: Pic thinks with ${local.model} in Ollama on this computer. Replies can be slow.`
        : needsKey
          ? "To chat with Pic, add your AI provider key in AI model settings below. You can still watch him, toss him fish and read his journal without one."
          : "Pic is listening.";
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
        if (failed) show(`Pic's last turn stopped with an error: ${String(ev.error || "unknown").slice(0, 220)}`, "status-error");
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
      } else {
        show(`Pic is thinking${localModel ? ` with ${localModel}` : ""}: step ${run.steps}, ${secs(step)} s${localModel ? ". On a laptop each step can take a minute" : ""}. Anything you type now is added as guidance to this turn.`);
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
