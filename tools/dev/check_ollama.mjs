// Checks that Ollama is running and has a model Pic can use, then prints the link to open.
//   npm run dev:ollama            (default model gemma4:e4b)
//   npm run dev:ollama -- qwen3:8b
const model = process.argv[2] || "gemma4:e4b";
const base = "http://127.0.0.1:11434/v1";
try {
  const res = await fetch(`${base}/models`);
  const ids = (await res.json()).data.map((m) => m.id);
  console.log(`Ollama is running. Models: ${ids.join(", ") || "(none)"}`);
  if (!ids.includes(model)) {
    console.log(`\n${model} is not pulled yet. Run:\n  ollama pull ${model}\n`);
    process.exit(1);
  }
  console.log(`\nStart the site in another terminal:\n  npm run serve\nThen open:\n  http://localhost:8080/?llm=ollama&ollama_model=${encodeURIComponent(model)}\n`);
} catch {
  console.log(`Ollama isn't answering at ${base}.\nInstall it from https://ollama.com, start it, then run:\n  ollama pull ${model}`);
  process.exit(1);
}
