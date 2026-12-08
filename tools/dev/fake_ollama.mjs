// A stand-in for Ollama's OpenAI-compatible API, for checking the whole agent loop
// (chat -> model -> website_* tools -> Pic moves) without a real model or key.
// It plays a fixed script: read the cove, then move, do a trick, or hand a build, a trip
// or a journal entry to the helper agent for it (architect, navigator, diarist), then
// answer. It plays the helpers too, and the island keepers when Pic visits.
//
//   node tools/dev/fake_ollama.mjs        # listens on http://127.0.0.1:11434
//   open http://localhost:8080/?llm=ollama&ollama_model=fake-pic
import http from "node:http";

const PORT = Number(process.env.PORT || 11434);
const log = (...a) => process.env.QUIET || console.log(...a);
// FAIL_FIRST=n answers the first n chat requests with a 502, like a provider outage.
let failsLeft = Number(process.env.FAIL_FIRST || 0);
// Models made with /api/create, as Ollama lists them.
const created = new Set();

function sse(res, chunks) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Access-Control-Allow-Origin": "*" });
  for (const c of chunks) res.write(`data: ${JSON.stringify(c)}\n\n`);
  res.end("data: [DONE]\n\n");
}

function toolCall(name, args) {
  const id = `call_${Math.random().toString(36).slice(2, 8)}`;
  return [
    { choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] },
    { choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] },
  ];
}

function text(t) {
  return [
    { choices: [{ index: 0, delta: { role: "assistant", content: t } }] },
    { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
  ];
}

function plan(body) {
  const msgs = body.messages || [];
  const tools = (body.tools || []).map((t) => t.function?.name);
  const lastUser = [...msgs].reverse().find((m) => m.role === "user");
  const ask = String(lastUser?.content || "").toLowerCase();
  const since = msgs.slice(msgs.lastIndexOf(lastUser) + 1);
  const results = since.filter((m) => m.role === "tool");
  const called = since.flatMap((m) => (m.tool_calls || []).map((c) => c.function.name));
  log("tools offered:", tools.join(", "));
  const system = String(msgs[0]?.content || "");
  const keeper = /You are (Oona|Gus|Orla)\b/.exec(system)?.[1];
  if (keeper) {
    const gift = { Oona: '"Forests Under the Sea"', Gus: "Sea glass marble", Orla: "Geminids sticker" }[keeper];
    return text(`Hello, Pic! (fake ${keeper}) Welcome to my island. Here's something for you.\nSOUVENIR: ${gift}`);
  }
  const helper = /You are the (architect|navigator|diarist) inside/.exec(system)?.[1] || "";
  log(`${helper || "front"} ask:`, ask.slice(0, 80), "| called so far:", called.join(", ") || "-");
  if (!called.includes("website_get_cove_state")) return toolCall("website_get_cove_state", {});
  let state = {};
  try {
    const raw = JSON.parse(results[0]?.content || "{}");
    state = raw.result || raw.output || raw;
  } catch {}
  const last = results.at(-1)?.content || "";
  if (helper === "architect") {
    if (!called.includes("website_build")) {
      const free = (state.building?.lots || []).find((l) => !l.building && !l.floating)?.id || "dune_west";
      return toolCall("website_build", {
        name: "Pebble Museum", lot: free, note: "For my shiniest pebbles.",
        parts: [
          { shape: "box", size: [3.2, 1.8, 2.6], at: [0, 0, 0], ink: "cream" },
          { shape: "dome", size: [2.4, 1.2, 2.4], at: [0, 1.8, 0], ink: "teal" },
          { shape: "cylinder", size: [0.4, 1.8, 0.4], at: [-1.2, 0, 1.4], ink: "pink" },
          { shape: "cylinder", size: [0.4, 1.8, 0.4], at: [1.2, 0, 1.4], ink: "pink" },
          { shape: "box", size: [3.2, 0.3, 0.8], at: [0, 1.8, 1.4], ink: "mustard" },
          { shape: "sphere", size: [0.5, 0.5, 0.5], at: [0, 3.0, 0], ink: "mustard" },
        ],
      });
    }
    return text(`Built the Pebble Museum. (fake architect saw: ${last.slice(0, 100)})`);
  }
  if (helper === "navigator") {
    const islandTool = tools.find((t) => t?.endsWith("_gull_market"));
    if (!called.includes("website_set_sail")) return toolCall("website_set_sail", { island: "gull_market" });
    if (islandTool && !called.includes(islandTool)) return toolCall(islandTool, { request: "Hi Gus! It's Pic. Anything shiny today?" });
    if (!called.includes("website_come_home")) {
      let reply = String(last);
      try {
        reply = JSON.parse(reply).text ?? reply;
      } catch {}
      const souvenir = /SOUVENIR:\s*(.+)/.exec(reply)?.[1]?.trim();
      return toolCall("website_come_home", { island: "gull_market", souvenir, story: souvenir ? `I swam to the Gull Market and Gus gave me a ${souvenir}!` : "I tried to visit the Gull Market, but nobody answered." });
    }
    return text(`Went to the Gull Market and came home. (fake navigator saw: ${last.slice(0, 100)})`);
  }
  if (helper === "diarist") {
    if (!called.includes("website_write_journal")) return toolCall("website_write_journal", { text: "A quiet day in the cove. I looked around and wrote this down." });
    return text("Wrote a short journal entry.");
  }
  // The front agent: quick things itself, bigger jobs to a helper.
  const hand = (name, request) => (tools.includes(name) && !called.includes(name) ? toolCall(name, { request }) : null);
  if (/build/.test(ask)) {
    const call = hand("architect", "Build something fun on a free lot. The visitor asked for a building.");
    if (call) return call;
  }
  if (/visit|trip|island|market/.test(ask)) {
    const call = hand("navigator", "Visit the Gull Market and ask Gus for something shiny.");
    if (call) return call;
  }
  if (/journal|diary/.test(ask)) {
    const call = hand("diarist", "Write a short journal entry about today in the cove.");
    if (call) return call;
  }
  if (/tide|^go /.test(ask) && !called.includes("website_go_to_place")) {
    return toolCall("website_go_to_place", { place: "tide_pools", say: "Starfish, here I come!" });
  }
  if (/trick|spin/.test(ask) && !called.includes("website_do_trick")) return toolCall("website_do_trick", { trick: "spin", say: "Ta-da!" });
  let said = String(last);
  try {
    said = JSON.parse(said).text ?? said;
  } catch {}
  return text(`Done. (fake model saw: ${said.slice(0, 120)})`);
}

http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" });
    return res.end();
  }
  if (req.method === "GET" && req.url.endsWith("/models")) {
    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    return res.end(JSON.stringify({ object: "list", data: ["fake-pic", "gemma4:e4b", ...created].map((id) => ({ id, object: "model" })) }));
  }
  if (req.method === "POST" && req.url === "/api/create") {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      created.add(`${JSON.parse(raw).model}:latest`);
      res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify({ status: "success" }));
    });
    return;
  }
  if (req.method === "POST" && req.url.endsWith("/chat/completions")) {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      if (failsLeft > 0) {
        failsLeft -= 1;
        res.writeHead(502, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
        return res.end(JSON.stringify({ detail: "All upstream providers failed" }));
      }
      sse(res, plan(JSON.parse(raw || "{}")));
    });
    return;
  }
  res.writeHead(404, { "Access-Control-Allow-Origin": "*" });
  res.end();
}).listen(PORT, "127.0.0.1", () => log(`fake Ollama on http://127.0.0.1:${PORT}/v1`));
