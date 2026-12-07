// Tests for Pic's free chat Worker (free-chat/src/index.js), with a fake Durable Object
// and a fake Otari. Nothing here touches the network.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { FreeChat, Allowance } from "../free-chat/src/index.js";

const SITE = "https://amelienorris.github.io";

/** A Durable Object storage stand-in with the calls the Allowance uses. */
class FakeStorage {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key); }
  async put(key, value) {
    if (typeof key === "object") for (const [k, v] of Object.entries(key)) this.map.set(k, v);
    else this.map.set(key, value);
  }
  async delete(keys) { for (const k of [].concat(keys)) this.map.delete(k); }
  async list({ prefix }) { return new Map([...this.map].filter(([k]) => k.startsWith(prefix))); }
}

function makeEnv(overrides = {}) {
  const env = {
    ALLOWED_ORIGINS: `${SITE},http://localhost:8080`,
    MODEL: "openai/gpt-oss-120b",
    UPSTREAM_URL: "https://api.otari.ai/api/v1",
    DAILY_BUDGET_USD: "1",
    MONTHLY_BUDGET_USD: "10",
    VISITOR_CALLS_PER_DAY: "60",
    VISITOR_CALLS_PER_MINUTE: "12",
    MAX_OUTPUT_TOKENS: "2048",
    PRICE_INPUT_PER_M: "0.25",
    PRICE_OUTPUT_PER_M: "1.00",
    FREE_CHAT_OFF: "0",
    OTARI_KEY: "otk_secret_test_key",
    VISITOR_SALT: "salt",
    ...overrides,
  };
  const storage = new FakeStorage();
  const allowance = new Allowance({ storage }, env);
  env.ALLOWANCE = {
    idFromName: (name) => name,
    get: () => ({ fetch: (url, init) => allowance.fetch(new Request(url, init)) }),
  };
  return { env, allowance, storage };
}

/** Runs the Worker and waits for its background work (the cost settling). */
async function call(env, { origin = SITE, ip = "203.0.113.7", body, method = "POST", path = "/v1/chat/completions" } = {}) {
  const pending = [];
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": ip };
  if (origin) headers.Origin = origin;
  const request = new Request(`https://pic-free-chat.example.workers.dev${path}`, {
    method,
    headers,
    body: method === "POST" ? JSON.stringify(body ?? { model: "anything", messages: [{ role: "user", content: "hi Pic" }] }) : undefined,
  });
  const response = await FreeChat.handle(request, env, { waitUntil: (p) => pending.push(p) });
  const text = await response.text();
  await Promise.all(pending);
  return { response, text };
}

const sse = (usage) => [
  `data: ${JSON.stringify({ choices: [{ delta: { content: "Arf!" } }] })}`,
  `data: ${JSON.stringify({ choices: [], usage })}`,
  "data: [DONE]",
  "",
].join("\n\n");

let sent;
const realFetch = globalThis.fetch;
beforeEach(() => {
  sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url, init, body: JSON.parse(init.body) });
    return new Response(sse({ prompt_tokens: 4000, completion_tokens: 200 }), { headers: { "Content-Type": "text/event-stream" } });
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

test("a visitor with no key gets Pic's answer, streamed, with the site's key added upstream", async () => {
  const { env } = makeEnv();
  const { response, text } = await call(env);
  assert.equal(response.status, 200);
  assert.match(text, /Arf!/);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), SITE);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://api.otari.ai/api/v1/chat/completions");
  assert.equal(sent[0].init.headers.Authorization, "Bearer otk_secret_test_key");
  // The key never goes back to the page.
  assert.doesNotMatch(text + JSON.stringify([...response.headers]), /otk_secret/);
});

test("the Worker picks the model and output limit, whatever the page asks for", async () => {
  const { env } = makeEnv();
  await call(env, { body: { model: "openai/gpt-5-pro", max_tokens: 100000, temperature: 2, messages: [{ role: "user", content: "hi" }], tools: [{ type: "function", function: { name: "toss_fish" } }] } });
  const body = sent[0].body;
  assert.equal(body.model, "openai/gpt-oss-120b");
  assert.equal(body.max_tokens, 2048);
  assert.equal(body.temperature, undefined);
  assert.equal(body.stream, true);
  assert.deepEqual(body.stream_options, { include_usage: true });
  assert.equal(body.tools.length, 1);
  assert.equal(body.tool_choice, "auto");
});

test("other sites are refused and the provider is never called", async () => {
  const { env } = makeEnv();
  const { response, text } = await call(env, { origin: "https://evil.example" });
  assert.equal(response.status, 403);
  assert.match(text, /only works on Pic's own site/);
  assert.equal(sent.length, 0);
  const none = await call(env, { origin: "" });
  assert.equal(none.response.status, 403);
});

test("the switch turns the free chat off", async () => {
  const { env } = makeEnv({ FREE_CHAT_OFF: "1" });
  const { response, text } = await call(env);
  assert.equal(response.status, 503);
  assert.match(text, /switched off/);
  assert.equal(sent.length, 0);
});

test("with no key set up, visitors are told to add their own", async () => {
  const { env } = makeEnv({ OTARI_KEY: "" });
  const { response, text } = await call(env);
  assert.equal(response.status, 503);
  assert.match(text, /isn't set up yet/);
});

test("a visitor's daily calls run out, and another visitor can still chat", async () => {
  const { env } = makeEnv({ VISITOR_CALLS_PER_DAY: "3", VISITOR_CALLS_PER_MINUTE: "100" });
  for (let i = 0; i < 3; i += 1) assert.equal((await call(env)).response.status, 200);
  const fourth = await call(env);
  assert.equal(fourth.response.status, 429);
  assert.match(fourth.text, /used today's free chat with Pic/);
  assert.equal((await call(env, { ip: "198.51.100.1" })).response.status, 200);
  assert.equal(sent.length, 4);
});

test("a visitor sending too fast is asked to wait", async () => {
  const { env } = makeEnv({ VISITOR_CALLS_PER_MINUTE: "2" });
  await call(env);
  await call(env);
  const third = await call(env);
  assert.equal(third.response.status, 429);
  assert.match(third.text, /a few messages a minute/);
});

test("the daily budget stops every visitor once spent", async () => {
  // Each call reserves about 2048 output tokens at $1/M (~$0.002) plus its input.
  const { env, storage } = makeEnv({ DAILY_BUDGET_USD: "0.003" });
  assert.equal((await call(env)).response.status, 200);
  // Settled at the real cost: 4000 in * 0.25/M + 200 out * 1/M = $0.0012.
  const day = new Date().toISOString().slice(0, 10);
  assert.ok(Math.abs(storage.map.get(`day:${day}`) - 0.0012) < 1e-9);
  const second = await call(env, { ip: "198.51.100.2" });
  assert.equal(second.response.status, 402);
  assert.match(second.text, /used up its budget/);
  assert.equal(sent.length, 1);
});

test("the monthly budget is a cap too", async () => {
  const { env } = makeEnv({ MONTHLY_BUDGET_USD: "0.001" });
  const { response } = await call(env);
  assert.equal(response.status, 402);
  assert.equal(sent.length, 0);
});

test("a refused upstream call gives its reservation back and shows a friendly line", async () => {
  const { env, storage } = makeEnv();
  globalThis.fetch = async () => new Response('{"error":"All upstream providers failed"}', { status: 502 });
  const { response, text } = await call(env);
  assert.equal(response.status, 502);
  assert.match(text, /couldn't answer just now/);
  assert.equal(response.headers.get("Content-Type"), "text/plain; charset=utf-8");
  const day = new Date().toISOString().slice(0, 10);
  assert.equal(storage.map.get(`day:${day}`), 0);
});

test("an answer with no usage numbers keeps the worst-case reservation as its cost", async () => {
  const { env, storage } = makeEnv();
  globalThis.fetch = async () => new Response("data: {\"choices\":[{\"delta\":{\"content\":\"hi\"}}]}\n\ndata: [DONE]\n\n");
  await call(env);
  const day = new Date().toISOString().slice(0, 10);
  assert.ok(storage.map.get(`day:${day}`) >= 2048 / 1_000_000);
});

test("visitors are counted by a salted hash, never by their IP address", async () => {
  const { env, storage } = makeEnv();
  await call(env, { ip: "203.0.113.7" });
  const keys = [...storage.map.keys()].join(" ");
  assert.doesNotMatch(keys, /203\.0\.113\.7/);
  assert.match(keys, /v:\d{4}-\d\d-\d\d:[0-9a-f]{24}/);
});

test("yesterday's visitor counts are forgotten", async () => {
  const { env, allowance, storage } = makeEnv({ VISITOR_CALLS_PER_DAY: "1" });
  allowance.now = () => new Date("2026-12-07T23:59:00Z");
  assert.equal((await call(env)).response.status, 200);
  assert.equal((await call(env)).response.status, 429);
  allowance.now = () => new Date("2026-12-08T00:01:00Z");
  assert.equal((await call(env)).response.status, 200);
  assert.ok(![...storage.map.keys()].some((k) => k.startsWith("v:2026-12-07")));
});

test("oversized or malformed requests are refused before any spend", async () => {
  const { env } = makeEnv();
  assert.equal((await call(env, { body: { messages: [] } })).response.status, 400);
  assert.equal((await call(env, { body: { messages: [{ role: "user", content: "x".repeat(500_000) }] } })).response.status, 413);
  assert.equal((await call(env, { path: "/v1/embeddings" })).response.status, 404);
  assert.equal(sent.length, 0);
});

test("the page's preflight and model list work for Pic's site", async () => {
  const { env } = makeEnv();
  const pre = await call(env, { method: "OPTIONS" });
  assert.equal(pre.response.status, 204);
  assert.equal(pre.response.headers.get("Access-Control-Allow-Origin"), SITE);
  const models = await call(env, { method: "GET", path: "/v1/models" });
  assert.equal(JSON.parse(models.text).data[0].id, "openai/gpt-oss-120b");
});
