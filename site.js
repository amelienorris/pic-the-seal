// Mounts Pic's agent network in the page. index.html loads it with
//   <script type="module" src="site.js"></script>
// The runtime fills the data-ns-slot elements inside #agent-app.
// Pic has no actions that cannot be undone, so the runtime's own confirmation dialog
// (for anything unexpected) and consent card (before contacting another site) are kept.

/** Boots the browser runtime in the chat panel. */
export class AssistantMount {
  /** Pic's first chat message once the visitor has a key. */
  static GREETING = "Arf! I'm Pic. Ask me anything about my cove, send me somewhere, toss me a fish, or ask me to build something. I love building.";

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      const engine = booted.engine;
      const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
      status.textContent = needsKey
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
