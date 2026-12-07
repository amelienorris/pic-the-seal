# Pic the seal

Pic is a harbor seal who lives in **Pic's Cove**, a little 3D world on the open agentic web.
He wanders on his own, naps on his rock, eats the fish visitors toss him, keeps a journal,
and builds things of his own design. Chat with him and he can really move around, do
tricks, write in his journal and build.

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).
It is an open agentic website as defined by the
[Worldwide Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md)
(MVP Profile, as of the start of the submission period on Nov 11, 2026; spec commit `fd872b9`).

## What's in the site

| Spec requirement | File |
| --- | --- |
| Public agent network (JSON, Neuro SAN format) | `pic_the_seal.network.json`, built from `pic_the_seal.hocon` |
| Agent-site manifest | `agent-manifest.json` (front agent `pic`), plus `links.json` |
| Browser runtime | `runtime/` (booted by `site.js`) |
| Interface for people | the 3D cove (`index.html`, `js/`) and the **Talk to Pic** chat |
| LLM and key settings (BYOK) | the chat's **AI model settings** panel |
| Agents act on the website | `site-actions.js`: `website_*` tools that move Pic, do tricks, feed him, write his journal and build |
| Callable by other agentic sites | network URL: `<site>/pic_the_seal` |

Discovery files written by the build: `agent-mcp.json`, `.well-known/nsdeploy.json`,
`.well-known/nsdeploy-agent.json`, `bridge/`.

## How Pic works

- **Body (code, no AI):** `js/world/` draws the cove with three.js and moves Pic. Everything
  is built from code, in a risograph print style.
- **Everyday habits (code, no AI):** `js/app.js` keeps Pic's mood (hunger, curiosity, energy,
  happiness), which drifts over time. When he gets bored he picks a place from his mood and
  favorite things. This runs for every visitor, with or without an AI key.
- **Mind (the agent network):** `pic_the_seal.hocon` defines Pic's personality. The agent reads
  the cove with `website_get_cove_state` and acts with `website_go_to_place`,
  `website_do_trick`, `website_toss_fish`, `website_write_journal`, `website_build` and
  `website_remove_building`.
- **Building:** Pic designs buildings as plain data: up to 24 simple shapes (box, cylinder,
  cone, sphere, dome, ring, wedge) in the cove's inks, on one of 12 lots. The site checks and
  clamps every design (`js/world/buildings.js`), so a model can never run code or break the
  world.
- **Memory:** each visitor's cove is saved in their browser. `state/pic_state.json` is Pic's
  shared story, which everyone starts from. A scheduled "brain" job will update it later.

## Run it locally

Needs Node.js 22 or newer.

```shell
npm run serve        # http://localhost:8080
npm test             # unit tests (actions, building rules, network build check)
npm run build:network  # rebuild pic_the_seal.network.json after editing the .hocon
```

To chat, open **AI model settings** in the chat panel and connect a provider (Otari or
OpenRouter, or paste a key). Your key stays in your browser. On localhost the runtime also
keeps it in a cookie, so use a key with a low spending limit and delete the saved setup
when you're done.

### Free local testing with Ollama

Run Pic on a free model on your own computer while you develop, with no key and no cost.

1. Install [Ollama](https://ollama.com) and pull a model that can call tools:
   `ollama pull gemma4:e4b` (about 3 GB; `qwen3:8b` or `llama3.1:8b` also work if your
   computer has the memory).
2. `npm run dev:ollama` checks that Ollama is running and prints the link to open.
3. `npm run serve`, then open `http://localhost:8080/?llm=ollama` (add
   `&ollama_model=qwen3:8b` to pick another model).

This only works on your own computer (`localhost`), never on the hosted site, and it
doesn't change your saved AI settings. Local models are slower and less clever than cloud
ones, so expect simpler buildings. To check the whole chat-to-action loop with no model at
all, run `npm run dev:fake-model` instead of Ollama: a scripted stand-in that reads the
cove, builds a "Pebble Museum", and answers.

Handy URL options for testing: `?hour=21` (night), `?style=picturebook|clay|paper|sunset`,
`?pic=harbor|pup|bean`.

## Hosting

Any static host works (GitHub Pages included; add nothing but the files). The public agent
files need `Access-Control-Allow-Origin: *`, which GitHub Pages sends by default. The
`.nojekyll` file keeps `.well-known/` published.

**Never commit API keys or GitHub tokens.** Anything the site serves is public.

## Privacy

Pic never asks for personal details. Visitor chats, offerings and journals stay in the
visitor's own browser. Chat messages and the cove's state go to the AI provider the visitor
chooses.

## License

Apache License 2.0. See `LICENSE` and `NOTICE` for third-party parts.
