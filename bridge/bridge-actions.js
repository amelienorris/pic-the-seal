// The one action Pic shares with other agent sites.
//
// Another agentic site that lists Pic's network as a partner loads bridge/action-bridge.html
// in a hidden frame. That page loads this module, and the caller's agent can then read
// Pic's news. It can't move Pic, build or write: those stay on Pic's own page.
//
// Only Pic's shared story is shared (state/pic_state.json, the file his brain job commits).
// It's public already, and holds no visitor's words: a visitor's own cove, offerings and
// notes live in their browser and never leave it. So any site may ask.
const STORY_URL = new URL("../state/pic_state.json", import.meta.url);
const LATEST = 3;

export class BridgeActions {
  /**
   * Make Pic's shared story into a short answer for another site's agent.
   *
   * :param story: The parsed state/pic_state.json.
   * :return: Pic's news: mood, latest journal entries, buildings and island trips.
   */
  static news(story) {
    const latest = (list) => (Array.isArray(list) ? list.slice(-LATEST).reverse() : []);
    return {
      who: "Pic, a harbor seal who lives in a little 3D cove on the open agentic web.",
      updated_at: story.updated_at || null,
      mood: story.mood || {},
      mood_scale: "0 to 10",
      latest_journal: latest(story.journal).map((j) => ({ at: j.at, text: j.text, souvenir: j.souvenir || null })),
      buildings: (story.buildings || []).map((b) => ({ name: b.design?.name, note: b.design?.note || "" })),
      latest_trips: latest(story.trips).map((t) => ({ at: t.at, island: t.island, souvenir: t.souvenir, story: t.story })),
      into_lately: (story.interests || []).filter((i) => i.status === "active").map((i) => ({ topic: i.topic, since: i.started_at, inspired_by: i.spark?.site?.name || null })),
      latest_drawings: latest(story.drawings).map((d) => ({ at: d.at, title: d.title, for_trade: d.price || null })),
      sites_explored: latest(story.explored).map((e) => ({ name: e.name, link: e.url, sparked: e.sparked || null })),
      visit: new URL("../", import.meta.url).href,
    };
  }

  static registerActions(actions) {
    actions.register({
      name: "get_pic_news",
      description: "Read Pic the seal's latest news from his cove: his mood (0 to 10), his newest journal entries, his buildings, his latest island trips, what he's into lately, his newest drawings and the agentic sites he explored. This is his shared story, the same for everyone. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: ["*"],
      timeoutMs: 15000,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      async execute() {
        const response = await fetch(STORY_URL, { cache: "no-store" });
        if (!response.ok) throw new Error(`Pic's story isn't available right now (HTTP ${response.status}).`);
        return BridgeActions.news(await response.json());
      },
    });
  }
}

export const registerActions = (actions) => BridgeActions.registerActions(actions);
