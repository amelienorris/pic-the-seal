// Pic's free chat: a Cloudflare Worker that lets a visitor with no AI key chat with Pic.
//
// The site's manifest names this Worker as its publisher-funded router
// (llm_router.publisher_funded in agent-manifest.json), so the page sends model calls here
// with no key. The Worker adds the site's Otari key, which never reaches the browser, and
// forwards the call, but only inside hard limits:
//
// - one model (MODEL), whatever the page asks for, and at most MAX_OUTPUT_TOKENS per answer;
// - a daily and a monthly spending cap for the whole site (DAILY_BUDGET_USD, MONTHLY_BUDGET_USD);
// - a daily and a per-minute call limit for each visitor, who is known only by a salted
//   hash of their IP address;
// - only pages in ALLOWED_ORIGINS, and FREE_CHAT_OFF switches it all off.
//
// Before each call the Worker reserves the most that call could cost. When the answer is
// done it swaps the reservation for the real cost from the provider's usage numbers. So
// the caps hold even while many calls run at once.
//
// Refusals are plain text written for the visitor; the page shows them as they are.

/** The Worker's request handling. Static methods, so tests can call them directly. */
export class FreeChat {
  /** The largest request body accepted, in bytes. Pic's prompt and tools are about 40 KB. */
  static MAX_BODY_BYTES = 400_000;

  /** The most messages one request may carry. */
  static MAX_MESSAGES = 300;

  /** Roughly how many characters make one token, for the cost estimate. Low on purpose. */
  static CHARS_PER_TOKEN = 3;

  /** Messages a visitor may see. Each says what happened and what they can do. */
  static TEXT = {
    off: "Pic's free chat is resting right now. You can still chat with him by adding your own AI key in ⚙ AI model settings.",
    origin: "Pic's free chat only works on Pic's own site.",
    visitorDay: "That's all of Pic's free chat for today. Come back tomorrow, or add your own AI key in ⚙ AI model settings to keep chatting.",
    visitorMinute: "Pic needs a breather. Free chats are limited to a few messages a minute, so wait a minute and try again.",
    budget: "Pic's free chat has used up its budget for now. Add your own AI key in ⚙ AI model settings to keep chatting, or come back later.",
    tooBig: "That conversation got too long for Pic's free chat. Press New chat to start a fresh one.",
    bad: "Pic's free chat didn't understand that request.",
    upstream: "Pic's AI provider couldn't answer just now. That's usually a short hiccup on their side, so try again in a minute.",
    setup: "Pic's free chat isn't set up yet. Add your own AI key in ⚙ AI model settings to chat with him.",
  };

  /** Worker entry point. */
  static async handle(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowed = FreeChat.allowedOrigins(env).includes(origin);
    const cors = allowed ? FreeChat.corsHeaders(origin) : {};

    if (request.method === "OPTIONS") {
      return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    }
    const path = url.pathname.replace(/\/+$/, "");
    if (request.method === "GET" && path === "/v1/models") {
      return Response.json({ object: "list", data: [{ id: env.MODEL, object: "model", owned_by: "pic-free-chat" }] }, { headers: cors });
    }
    if (request.method !== "POST" || path !== "/v1/chat/completions") {
      return FreeChat.refuse(404, "Not found.", cors);
    }
    if (!allowed) return FreeChat.refuse(403, FreeChat.TEXT.origin, cors);
    if (env.FREE_CHAT_OFF === "1") return FreeChat.refuse(503, FreeChat.TEXT.off, cors);
    if (!env.OTARI_KEY) return FreeChat.refuse(503, FreeChat.TEXT.setup, cors);

    const raw = await request.text();
    if (raw.length > FreeChat.MAX_BODY_BYTES) return FreeChat.refuse(413, FreeChat.TEXT.tooBig, cors);
    let asked;
    try {
      asked = JSON.parse(raw);
    } catch {
      return FreeChat.refuse(400, FreeChat.TEXT.bad, cors);
    }
    const body = FreeChat.upstreamBody(asked, env);
    if (!body) return FreeChat.refuse(400, FreeChat.TEXT.bad, cors);
    if (body.messages.length > FreeChat.MAX_MESSAGES) return FreeChat.refuse(413, FreeChat.TEXT.tooBig, cors);

    const visitor = await FreeChat.visitorId(request, env);
    const reserve = FreeChat.worstCaseCost(JSON.stringify(body).length, body.max_tokens, env);
    const allowance = FreeChat.allowanceStub(env);
    const verdict = await allowance.call("reserve", { visitor, reserve });
    if (!verdict.ok) {
      const status = verdict.reason === "budget" ? 402 : 429;
      return FreeChat.refuse(status, FreeChat.TEXT[verdict.reason] || FreeChat.TEXT.budget, cors);
    }

    let upstream;
    try {
      upstream = await fetch(`${env.UPSTREAM_URL.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.OTARI_KEY}` },
        body: JSON.stringify(body),
      });
    } catch (error) {
      ctx.waitUntil(allowance.call("settle", { ticket: verdict.ticket, actual: 0 }));
      console.log("upstream fetch failed", String(error));
      return FreeChat.refuse(502, FreeChat.TEXT.upstream, cors);
    }
    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => "");
      // A refused call is not billed, so give the reservation back.
      ctx.waitUntil(allowance.call("settle", { ticket: verdict.ticket, actual: 0 }));
      console.log("upstream refused", upstream.status, detail.slice(0, 500));
      return FreeChat.refuse(502, FreeChat.TEXT.upstream, cors);
    }

    // Stream the answer to the page, and read a copy for the usage numbers.
    const [toPage, toMeter] = upstream.body.tee();
    ctx.waitUntil(
      FreeChat.readUsage(toMeter).then((usage) => {
        const actual = usage ? FreeChat.cost(usage.prompt_tokens, usage.completion_tokens, env) : reserve;
        return allowance.call("settle", { ticket: verdict.ticket, actual });
      }),
    );
    return new Response(toPage, {
      status: 200,
      headers: { ...cors, "Content-Type": upstream.headers.get("Content-Type") || "text/event-stream", "Cache-Control": "no-store" },
    });
  }

  /** The request sent to the provider: the page's conversation, with the Worker's own model and limits. */
  static upstreamBody(asked, env) {
    if (!asked || typeof asked !== "object" || !Array.isArray(asked.messages) || !asked.messages.length) return null;
    const body = {
      model: env.MODEL,
      messages: asked.messages,
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: Number(env.MAX_OUTPUT_TOKENS) || 2048,
    };
    if (Array.isArray(asked.tools) && asked.tools.length) {
      body.tools = asked.tools;
      body.tool_choice = asked.tool_choice === "none" ? "none" : "auto";
    }
    return body;
  }

  /** The most a call could cost, in US dollars, from its size and its output limit. */
  static worstCaseCost(bodyChars, maxTokens, env) {
    return FreeChat.cost(Math.ceil(bodyChars / FreeChat.CHARS_PER_TOKEN), maxTokens, env);
  }

  /** The cost of a call in US dollars. */
  static cost(inputTokens, outputTokens, env) {
    const inPrice = Number(env.PRICE_INPUT_PER_M) || 0;
    const outPrice = Number(env.PRICE_OUTPUT_PER_M) || 0;
    return ((Number(inputTokens) || 0) * inPrice + (Number(outputTokens) || 0) * outPrice) / 1_000_000;
  }

  /**
   * Read a streamed answer to its end and return its usage numbers, or null when the
   * provider sent none (then the reservation is kept as the cost).
   */
  static async readUsage(stream) {
    const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let usage = null;
    const take = (line) => {
      if (!line.startsWith("data:")) return;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") return;
      try {
        const chunk = JSON.parse(data);
        if (chunk?.usage && typeof chunk.usage === "object") usage = chunk.usage;
      } catch {}
    };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop();
        lines.forEach(take);
      }
      take(buffer);
    } catch (error) {
      console.log("could not read usage", String(error));
    }
    return usage;
  }

  /** A short id for the visitor: a salted hash of their IP address. The address is not kept. */
  static async visitorId(request, env) {
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const bytes = new TextEncoder().encode(`${env.VISITOR_SALT || "pic-free-chat"}|${ip}`);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(hash.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  static allowedOrigins(env) {
    return String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  }

  static corsHeaders(origin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
  }

  /** A refusal the page shows to the visitor as written. */
  static refuse(status, text, cors) {
    return new Response(text, { status, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }

  /** Calls the one Allowance object that holds every counter. */
  static allowanceStub(env) {
    const stub = env.ALLOWANCE.get(env.ALLOWANCE.idFromName("site"));
    return {
      async call(op, args) {
        const res = await stub.fetch(`https://allowance/${op}`, { method: "POST", body: JSON.stringify(args) });
        return res.json();
      },
    };
  }
}

/**
 * The site's spend and each visitor's calls, in one Durable Object so every request sees
 * the same numbers. Requests to it run one at a time, so a check and its update never
 * interleave with another request's.
 *
 * Stored: "day:<date>" and "month:<yyyy-mm>" spend in US dollars (with open reservations),
 * and "v:<date>:<visitor>" call counts. Per-minute counts are kept in memory only.
 */
export class Allowance {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.tickets = new Map(); // ticket -> {day, month, reserve}
    this.minute = new Map(); // visitor -> {minute, count}
    this.nextTicket = 1;
    this.now = () => new Date();
  }

  async fetch(request) {
    const op = new URL(request.url).pathname.slice(1);
    const args = await request.json();
    const result = op === "reserve" ? await this.reserve(args) : op === "settle" ? await this.settle(args) : { ok: false };
    return Response.json(result);
  }

  /** Check every limit, and when all pass, count the call and reserve its worst-case cost. */
  async reserve({ visitor, reserve }) {
    const now = this.now();
    const day = now.toISOString().slice(0, 10);
    const month = day.slice(0, 7);
    const minute = Math.floor(now.getTime() / 60000);
    await this.forgetOldDays(day);

    const perMinute = Number(this.env.VISITOR_CALLS_PER_MINUTE) || 12;
    const seen = this.minute.get(visitor);
    const minuteCount = seen && seen.minute === minute ? seen.count : 0;
    if (minuteCount >= perMinute) return { ok: false, reason: "visitorMinute" };

    const visitorKey = `v:${day}:${visitor}`;
    const calls = (await this.storage.get(visitorKey)) || 0;
    if (calls >= (Number(this.env.VISITOR_CALLS_PER_DAY) || 60)) return { ok: false, reason: "visitorDay" };

    const daySpent = (await this.storage.get(`day:${day}`)) || 0;
    const monthSpent = (await this.storage.get(`month:${month}`)) || 0;
    if (daySpent + reserve > Number(this.env.DAILY_BUDGET_USD || 0)) return { ok: false, reason: "budget" };
    if (monthSpent + reserve > Number(this.env.MONTHLY_BUDGET_USD || 0)) return { ok: false, reason: "budget" };

    this.minute.set(visitor, { minute, count: minuteCount + 1 });
    await this.storage.put({ [visitorKey]: calls + 1, [`day:${day}`]: daySpent + reserve, [`month:${month}`]: monthSpent + reserve });
    const ticket = String(this.nextTicket++);
    this.tickets.set(ticket, { day, month, reserve });
    return { ok: true, ticket };
  }

  /** Swap a call's reservation for what it really cost. */
  async settle({ ticket, actual }) {
    const held = this.tickets.get(String(ticket));
    if (!held) return { ok: false };
    this.tickets.delete(String(ticket));
    const change = Math.max(0, Number(actual) || 0) - held.reserve;
    for (const key of [`day:${held.day}`, `month:${held.month}`]) {
      const spent = (await this.storage.get(key)) || 0;
      await this.storage.put(key, Math.max(0, spent + change));
    }
    return { ok: true };
  }

  /** Drop visitor counts from earlier days, once a day. */
  async forgetOldDays(day) {
    if (this.lastDay === day) return;
    const old = [];
    for (const key of (await this.storage.list({ prefix: "v:" })).keys()) {
      if (!key.startsWith(`v:${day}:`)) old.push(key);
    }
    for (let i = 0; i < old.length; i += 128) await this.storage.delete(old.slice(i, i + 128));
    this.lastDay = day;
    this.minute.clear();
  }
}

export default {
  fetch: (request, env, ctx) => FreeChat.handle(request, env, ctx),
};
