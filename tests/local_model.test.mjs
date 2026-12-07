import { test } from "node:test";
import assert from "node:assert/strict";
import { AssistantMount } from "../site.js";

function at(url) {
  globalThis.location = new URL(url);
  return AssistantMount.localModelSetup();
}

test("local Ollama mode turns on only on this computer, with the fixed Ollama address", () => {
  assert.deepEqual(at("http://localhost:8080/?llm=ollama"), { byokKey: "ollama", router: "http://127.0.0.1:11434/v1", model: "pic-gemma4-e4b" });
  assert.equal(at("http://127.0.0.1:8080/?llm=ollama&ollama_model=qwen3:8b").model, "qwen3:8b");
  assert.deepEqual(at("https://amelienorris.github.io/pic-the-seal/?llm=ollama"), {});
  assert.deepEqual(at("http://localhost:8080/"), {});
});

test("a strange model name falls back to the default", () => {
  assert.equal(at("http://localhost:8080/?llm=ollama&ollama_model=<script>").model, "pic-gemma4-e4b");
});
