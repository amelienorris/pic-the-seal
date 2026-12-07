import { test } from "node:test";
import assert from "node:assert/strict";
import { AssistantMount } from "../site.js";
import { isPublishedModel } from "../runtime/model.js";

function at(url) {
  globalThis.location = new URL(url);
  return AssistantMount.localModelSetup();
}

test("local Ollama mode turns on only on this computer, with the fixed Ollama address", () => {
  assert.deepEqual(at("http://localhost:8080/?llm=ollama"), { byokKey: "ollama", router: "http://127.0.0.1:11434/v1", model: "gemma4:e4b" });
  assert.equal(at("http://127.0.0.1:8080/?llm=ollama&ollama_model=qwen3:8b").model, "qwen3:8b");
  assert.deepEqual(at("https://amelienorris.github.io/pic-the-seal/?llm=ollama"), {});
  assert.deepEqual(at("http://localhost:8080/"), {});
});

test("a strange model name falls back to the default", () => {
  assert.equal(at("http://localhost:8080/?llm=ollama&ollama_model=<script>").model, "gemma4:e4b");
});

test("Pic uses a bigger-memory copy of the local model, making it if needed", async () => {
  globalThis.location = new URL("http://localhost:8080/?llm=ollama");
  const calls = [];
  const models = ["gemma4:e4b"];
  globalThis.fetch = async (url, init) => {
    calls.push([url, init?.method || "GET", init?.body ? JSON.parse(init.body) : null]);
    if (url.endsWith("/v1/models")) return { ok: true, json: async () => ({ data: models.map((id) => ({ id })) }) };
    if (url.endsWith("/api/create")) return { ok: true, json: async () => ({ status: "success" }) };
    throw new Error("unexpected");
  };
  assert.deepEqual(await AssistantMount.prepareOllama("gemma4:e4b"), { model: "pic-gemma4-e4b:latest", note: "" });
  assert.deepEqual(calls[1][2], { model: "pic-gemma4-e4b", from: "gemma4:e4b", parameters: { num_ctx: 16384 }, stream: false });
  models.push("pic-gemma4-e4b:latest");
  calls.length = 0;
  // Ollama lists the copy as "pic-gemma4-e4b:latest", and the chat only sends to a
  // model under the exact name the server lists (it refused "pic-gemma4-e4b" before).
  const reused = (await AssistantMount.prepareOllama("gemma4:e4b")).model;
  assert.equal(reused, "pic-gemma4-e4b:latest");
  assert.ok(isPublishedModel(reused, models));
  assert.equal(calls.length, 1, "an existing copy is reused");
  assert.match((await AssistantMount.prepareOllama("qwen3:8b")).note, /ollama pull qwen3:8b/);
});

test("visitors see a plain explanation for provider errors", () => {
  assert.match(AssistantMount.friendlyError('LLM HTTP 502: {"detail":"All upstream providers failed"}'), /couldn't answer just now/);
  assert.match(AssistantMount.friendlyError("LLM HTTP 401: bad key"), /didn't accept your key/);
  assert.match(AssistantMount.friendlyError("LLM HTTP 402: insufficient credit"), /run out of credit/);
  assert.match(AssistantMount.friendlyError("third_party_data_sharing_blocked"), /data settings/);
  assert.equal(AssistantMount.friendlyError("something odd"), "");
});
