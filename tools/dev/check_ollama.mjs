// Checks that Ollama is running and has a model Pic can use, makes a copy of it with a
// context window big enough for Pic, then prints the link to open.
//   npm run dev:ollama            (default model gemma4:e4b)
//   npm run dev:ollama -- qwen3:8b
//
// The page also makes this copy by itself when you open ?llm=ollama, so this script is
// optional. It is handy to check that Ollama works.
//
// Why the copy: on most laptops Ollama gives a model only a 4k-token context window.
// Pic's instructions, tools and cove state are bigger than that, so Ollama silently cuts
// the start of the prompt and the model stalls after its first tool call. The copy,
// named pic-<model>, is the same model with num_ctx set to CONTEXT. It takes no extra disk.
const model = process.argv[2] || "gemma4:e4b";
export const CONTEXT = 16384;
const api = "http://127.0.0.1:11434";

/** The name of Pic's copy of a model: "gemma4:e4b" -> "pic-gemma4-e4b". */
export function picModelName(name) {
  return `pic-${name.replace(/[:/]/g, "-")}`;
}

async function main() {
  let ids;
  try {
    const res = await fetch(`${api}/v1/models`);
    ids = (await res.json()).data.map((m) => m.id);
  } catch {
    console.log(`Ollama isn't answering at ${api}.\nInstall it from https://ollama.com, start it, then run:\n  ollama pull ${model}`);
    process.exit(1);
  }
  console.log(`Ollama is running. Models: ${ids.join(", ") || "(none)"}`);
  if (!ids.some((id) => id === model || id === `${model}:latest`)) {
    console.log(`\n${model} is not pulled yet. Run:\n  ollama pull ${model}\n`);
    process.exit(1);
  }
  const copy = picModelName(model);
  let use = copy;
  try {
    const res = await fetch(`${api}/api/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: copy, from: model, parameters: { num_ctx: CONTEXT }, stream: false }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    console.log(`Made ${copy}: ${model} with a ${CONTEXT}-token context window.`);
  } catch (error) {
    use = model;
    process.exitCode = 1;
    console.log(`Couldn't make ${copy} (${error.message}).`);
    console.log(`Give Ollama a bigger context window yourself instead: in the Ollama app's settings,`);
    console.log(`set Context length to 16k or more, or start it with  OLLAMA_CONTEXT_LENGTH=${CONTEXT} ollama serve`);
  }
  console.log(`\nStart the site in another terminal:\n  npm run dev\nThen open:\n  http://localhost:8080/?llm=ollama&ollama_model=${encodeURIComponent(use)}\n`);
  console.log("The first reply is slow while the model loads. Each step can take a minute on a laptop without a big GPU.");
}

// Compare as file URLs, so this also runs on Windows (C:\\... paths).
import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
