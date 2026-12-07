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
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
        ...local,
      });
      AssistantMount.engine = booted.engine;
      // "How Pic thinks" follows the runtime's trace of model steps and tool calls.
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
        ? `Local test mode: Pic thinks with ${local.model} in Ollama on this computer. Replies can be slow.`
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
