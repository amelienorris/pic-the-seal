# Pic the seal

Pic is a harbor seal who lives in **Pic's Cove**, a little 3D world on the open agentic web.
He wanders on his own, naps on his rock, eats the fish visitors toss him, keeps a journal,
and builds things of his own design. Chat with him and he can really move around, do
tricks, write in his journal and build.

**Live:** https://amelienorris.github.io/pic-the-seal/

## Who Pic is for

Most people have never watched an AI agent work: what it looks at, which tools it picks,
and when it says no. Pic shows all of it. He is for **people meeting AI agents for the first
time**, including young people in tech programs. They can chat with him with no key, watch
each step in **How Pic thinks**, and see that his actions come from real tool results.
He is also for **builders of the agentic web**. Pic visits other agent sites, charts them in
his atlas, and the tools he was built with are free to reuse (see [Tools you can reuse](#tools-you-can-reuse)).

**Missions for first-timers.** Five two-minute missions (the **Missions** strip under Pic's
mood) each teach one idea and earn a stamp: ask him to build (agents act through tools), ask
for a pizza (agents have limits), take an island trip (consent before contacting another
site), chart a site in the atlas (agent sites can be found and checked) and give him free time
(autonomy you can watch). Stamps stay in the browser and travel in the cove code
(`js/missions.js`). For groups, [`facilitator.html`](facilitator.html) is a printable
30-minute session plan for youth tech programs that collects no personal details.

Pic never asks for personal details, so he is safe to share with an all-ages audience.
See [SECURITY.md](SECURITY.md) for how keys, visitor data and other sites are handled.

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
| Callable by other agentic sites | network URL: `<site>/pic_the_seal`; its bridge shares one read action, `get_pic_news` (`bridge/bridge-actions.js`) |
| Calls other agentic sites | three neighbor islands in `islands/`, each its own small agent site |

Discovery files written by the build: `agent-mcp.json`, `.well-known/nsdeploy.json`,
`.well-known/nsdeploy-agent.json`, `bridge/`. Pic's A2A-style agent card for agent indexes is
`.well-known/agent-card.json`, built from the manifest with `npm run build:agent-card`. The site is
static, so the card points other agents at Pic's partner URL rather than an A2A endpoint.

## How Pic works

- **Body (code, no AI):** `js/world/` draws the cove with three.js and moves Pic. Everything
  is built from code, in a risograph print style.
- **Everyday habits (code, no AI):** `js/app.js` keeps Pic's mood (hunger, curiosity, energy,
  happiness), which drifts over time. When he gets bored he picks a place from his mood and
  favorite things. This runs for every visitor, with or without an AI key.
- **Mind (a team of agents):** `pic_the_seal.hocon` defines four cooperating agents. The
  front agent, `pic`, talks with the visitor and does the quick things itself: it reads the
  cove with `website_get_cove_state` and acts with `website_go_to_place`, `website_do_trick`
  and `website_toss_fish`. Bigger jobs go to a helper, which gets only the tools for that
  job:
  - the **architect** designs and builds (`website_build`, `website_remove_building`);
  - the **navigator** runs island trips (`website_set_sail`, the islands' partner tools,
    `website_come_home`);
  - the **diarist** keeps the journal, interests and sketchbook (`website_write_journal`,
    `website_new_interest`, `website_note_interest`, `website_draw`, `website_make_stamp`).

  A helper can't see the chat; the front agent passes what it needs in one short request
  and then tells the visitor what happened. Each agent's `website_tools` list says which
  `website_*` tools it holds, and helpers skip the chat's forms (`cruse: false`), so their
  prompts stay small and the free chat stays cheap. A quick chat uses only the front agent.
- **Building:** Pic designs buildings as plain data: up to 24 parts in the cove's inks, on
  one of 12 lots. A part is a simple shape (box, cylinder, cone, sphere, dome, ring, wedge,
  capsule, taper, pyramid), which can lean (`tilt`) and come in mirrored pairs (`mirror`), or
  a ready-made piece (seal, face, door, window, roof, tower, lantern, tree, flag, base). A
  piece is a fixed recipe of simple shapes kept in the site's code, so even a small model's
  "seal friend" looks like a seal. The architect's prompt has worked examples (seal,
  lighthouse, snowman, hut). The site checks and clamps every design
  (`js/world/buildings.js`), so a model can never run code or break the world.
- **Island trips (agent to agent):** `islands/` holds three neighbor islands, each a small
  agentic website of its own: Tidewater Library (Oona the octopus, true ocean facts), Gull
  Market (Gus the gull, trinkets and gossip) and Otter Observatory (Orla the otter, the
  night sky). A trip is `website_set_sail`, then the island's partner tool, then
  `website_come_home`: Pic dives through that island's portal buoy, the island's own agent
  answers (it runs in the visitor's browser, after the consent card when it's on another
  origin), and Pic swims home with a souvenir and a journal entry.
- **Special interests (he grows his own):** like a real pet who suddenly falls for trains,
  Pic gets really into things (`js/interests.js`). An interest starts from a spark: something
  he stumbles on in the cove when he's curious (no AI needed), a visitor's word, an island
  trip, or an agentic site he found while exploring. It deepens through five stages as he
  notes what he learns, draws and builds: *just noticed*, *reading up*, *making things*
  (he can now make his own drawing tools, called stamps), *superfan* (he can put drawings up
  for trade, priced in fish) and *lifelong love*. Interests he stops thinking about fade into
  past phases after five days. He's into three things at most at once. Tools:
  `website_new_interest`, `website_note_interest`, `website_draw`, `website_make_stamp`.
- **Sketchbook:** drawings and stamps are plain data (lines, circles, boxes, paths and stamps
  on a 100 by 100 page, `js/sketch.js`), checked and clamped like buildings and drawn as SVG
  one attribute at a time, so a model can never inject markup or code. They show in the
  journal next to what Pic is into.
- **Exploring the agentic web:** on some brain runs Pic picks a site from the community's
  [list of agentic websites](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/agentic_websites.md)
  (entries arrive by reviewed pull requests), reads its public agent card, and may take an
  idea from it as a new interest. He only reads the card; he never talks to the site's
  agent, and its words reach him marked as data, not instructions. The atlas lists the sites
  he explored and which interest each one sparked.
- **How Pic thinks:** a live panel (`js/mind.js`) that names the agents in the team and
  shows each model step, hand-off to a helper, tool call and island visit from the
  runtime's trace, in plain words (a helper's own steps are indented under its name), with a thought cloud over Pic and
  a ring where he decided to go. It also logs his instinct decisions (the no-AI habits).
- **Atlas of the agentic web:** a hand-drawn chart (`js/atlas.js`) of the cove and the
  islands, with routes that turn bold once Pic has swum them, and a card for each site read
  live from its public `agent-manifest.json`. Visitors can chart any other site that
  publishes an agent card. Pic never contacts those.
- **Site checks:** every atlas card carries a stamp (passed, issues found or unreachable) from `js/verify.js`: does the site's
  `agent-manifest.json` load and let other sites read it (CORS), does its network file parse and
  pass the runtime's validation, and does its front agent exist? It reads public files only and
  never runs the site's agents. The brain job checks Pic's own site and the islands during his
  free time and saves the results in `state/pic_state.json`. Check any site with
  `npm run check:site -- <address>`, or use `tools/agentify/scripts/check_partner.mjs` for the full partner report.
- **Ask Pic from other sites:** any agentic site can list `https://amelienorris.github.io/pic-the-seal/pic_the_seal`
  as a partner. Its visitors can then ask Pic how he's doing. Pic's bridge shares one read action,
  `get_pic_news`: his mood, newest journal entries, buildings and island trips from his shared
  story. Other sites can't move him or build, and no visitor's own cove or words are shared.
- **Look:** the chat, buttons and panels use a "harbor notebook" style, with rubber-stamp
  buttons, a ruled chat page and postcard dialogs, set in Bricolage Grotesque (`vendor/fonts/`, OFL).
  The audit and plan are in `design-plans/`.
- **Memory:** each visitor's cove is saved in their browser. `state/pic_state.json` is Pic's
  shared story, which everyone starts from. The brain job updates it.
- **Brain job (lives while you're away):** `.github/workflows/pic-brain.yml` runs every six
  hours. `tools/brain/run.mjs` serves the site on the runner, opens it in a headless
  browser and gives Pic free time with his real agent loop. Only Pic's own new journal
  entries, buildings and trips are merged into `state/pic_state.json` and committed. What he
  did shows in **How Pic thinks** under "While nobody was watching".

## Run it locally

Needs Node.js 22 or newer.

```shell
npm run dev            # Pic on http://localhost:8080, the islands on http://127.0.0.1:8101
npm test               # unit tests (actions, buildings, islands, atlas, interests, sketchbook, brain, network, agent team)
npm run build:network  # rebuild pic_the_seal.network.json after editing the .hocon
npm run build:islands  # rebuild the islands' networks after editing their .hocon files
```

`npm run dev` serves Pic and the islands as two separate origins, so a trip on your
computer crosses sites exactly as it will when hosted (with the consent card). The repo
names the islands by their hosted URLs; the dev server swaps in the local ones as it serves
the files, so nothing in the repo changes. (`npm run serve` still serves Pic alone.)

On the hosted site, visitors with no key get a few free messages a day through the free
chat Worker (`free-chat/`, see its README). To use your own key, open **AI model settings**
in the chat panel and connect a provider (Otari or OpenRouter, or paste a key). Your key stays in your browser. On localhost the runtime also
keeps it in a cookie, so use a key with a low spending limit and delete the saved setup
when you're done.

### Free local testing with Ollama

Run Pic on a free model on your own computer while you develop, with no key and no cost.

1. Install [Ollama](https://ollama.com) and pull a model that can call tools:
   `ollama pull gemma4:e4b` (about 3 GB; `qwen3:8b` or `llama3.1:8b` also work if your
   computer has the memory).
2. `npm run dev`, then open `http://localhost:8080/?llm=ollama` (add
   `&ollama_model=qwen3:8b` to pick another model).

On first load the page asks Ollama to make `pic-gemma4-e4b`: the same model with a
16k-token context window, because Ollama's 4k default on most laptops is too small for Pic
and makes him stall after his first tool call. It takes no extra disk. (`npm run
dev:ollama` does the same from a terminal and checks that Ollama is running.)

This only works on your own computer (`localhost`), never on the hosted site, and it
doesn't change your saved AI settings. Local models are slower and less clever than cloud
ones, so expect simpler buildings. To check the whole chat-to-action loop with no model at
all, run `npm run dev:fake-model` instead of Ollama: a scripted stand-in that reads the
cove, hands a build to the architect (a "Pebble Museum"), a trip to the navigator (the Gull
Market) or a journal entry to the diarist, and answers. It plays the island
keepers too.

`npm run brain -- --ollama pic-gemma4-e4b --dry-run` runs the brain job against Ollama and
prints what Pic did without changing `state/pic_state.json`. Add `--plan explore`, `deepen`,
`spark` or `free` to pick what his free time is about (by default it's chosen at random from
his interests and what he finds).

Handy URL options for testing: `?hour=21` (night), `?style=picturebook|clay|paper|sunset`,
`?pic=harbor|pup|bean`.

## Tools you can reuse

Everything here is Apache 2.0. Other entrants are welcome to lift any of it.

| Tool | What it does | Where |
| --- | --- | --- |
| Brain job | Gives a browser-only agent site "free time" on a schedule: serves the site in a GitHub Action, runs the real agent loop in a headless browser, and commits only the agent's own new state. | `.github/workflows/pic-brain.yml`, `tools/brain/run.mjs` |
| Ollama context helper | Makes a local Ollama model with a 16k context window so small models don't stall after their first tool call, and checks that Ollama is running. | `tools/dev/check_ollama.mjs` |
| Scripted fake model | An Ollama-compatible stand-in that walks the whole chat-to-action loop with no model and no key. Good for tests and demos. | `tools/dev/fake_ollama.mjs` |
| Build preview | Renders building designs in the real cove and saves a picture of each, to check new shapes or pieces by eye: `node tools/dev/build_preview.mjs designs.json out/`. | `tools/dev/build_preview.mjs` |
| Two-origin dev server | Serves the site and its partner sites on separate local origins, so cross-site trips and the consent card behave as they will when hosted. | `tools/dev/serve_dev.mjs` |
| Island builder | Builds small partner agent sites from a HOCON file each. | `tools/islands/build_islands.mjs` |
| Partner checker | Reads a partner site's public agent files the way a browser does, checks headers, and says what to add to your site. `node tools/agentify/scripts/check_partner.mjs <partner network URL>` | `tools/agentify/scripts/check_partner.mjs` |
| Atlas | Draws a chart of agent sites from their public `agent-manifest.json` files. | `js/atlas.js` |

## Get Pic listed

Ways for people and agents to find Pic. These are steps for the maintainer; nothing in the
repo does them automatically.

1. **The challenge's list of agentic websites.** Open a pull request to
   [`docs/agentic_websites.md`](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/agentic_websites.md)
   in `cognizant-ai-labs/agentic-web`, adding one table row:

   ```markdown
   | [https://amelienorris.github.io/pic-the-seal/](https://amelienorris.github.io/pic-the-seal/) | Pic the seal | Pic's Cove, a small 3D website run by its agent, Pic. Ask what's happening in the cove, have him build something, read his journal, or watch each step he takes in How Pic thinks. | <Devpost team> | [Link](https://amelienorris.github.io/pic-the-seal/pic_the_seal) |
   ```

   Then say hello in the repo's
   [Agentic Web Ideas](https://github.com/cognizant-ai-labs/agentic-web/discussions/categories/ideas)
   discussion.
2. **The NANDA Index.** [NANDA Index](https://nandaindex.org/) maps an agent's name to an
   "Agent Facts" card and an endpoint. Registration runs through
   [my.nandaindex.org](https://my.nandaindex.org) and asks for an email address it verifies.
   Use a project or team email, not a personal one, and point the record at
   `https://amelienorris.github.io/pic-the-seal/agent-manifest.json` (or an A2A agent card at
   `.well-known/agent-card.json`, if one is published). Check the
   [developer docs](https://nandaindex.org/developers) for the current fields before you submit.
3. **The GitHub repo itself.** Add a description, the live URL and topics such as
   `agentic-web`, `ai-agent`, `neuro-san` and `threejs` in the repo's About box.

## Hosting

Any static host works (GitHub Pages included; add nothing but the files). The public agent
files need `Access-Control-Allow-Origin: *`, which GitHub Pages sends by default. The
`.nojekyll` file keeps `.well-known/` published.

The islands live under `islands/` and are published on a second site, so a trip from Pic's
Cove crosses a real site boundary. The repo is deployed to Cloudflare as well (Workers
Builds connected to this repo, project `pic-islands`, production branch `main`). It has no
build step: `wrangler.jsonc` serves the repo as static assets, `.assetsignore` leaves out
dev-only folders, and `_headers` sends `Access-Control-Allow-Origin: *` so Pic's page can read the islands' agent files.
`islands/islands.json` names that host (`https://pic-islands.pic-free-chat.workers.dev`). To move the islands again, run

    npm run islands:host -- https://<new-host>            # path defaults to /islands/

which updates `hosted_origin` and `path`, the partner URLs, `link_labels` and tool names in
`pic_the_seal.hocon`, and `allowed_peers` in `agent-manifest.json`, then rebuilds the
network. `npm test` checks they agree. GitHub Pages still serves a copy of the islands,
but Pic only visits the ones on their own host.

To turn on the brain job, add a repository secret `PIC_LLM_KEY` (Settings > Secrets and
variables > Actions), and optionally variables `PIC_LLM_BASE_URL` and `PIC_LLM_MODEL`.
Use a key with a low spending limit. Without the secret the job skips. If the provider
fails, the job tries twice more, the second time with a different model, and the log
says in plain words what went wrong.

**Never commit API keys or GitHub tokens.** Anything the site serves is public. See
[SECURITY.md](SECURITY.md) for the full policy and how to report a problem.

## Privacy

Pic never asks for personal details. Visitor chats, offerings and journals stay in the
visitor's own browser. Chat messages and the cove's state go to the AI provider the visitor
chooses. On a trip, Pic sends the island only his own short question, and the island's
agent runs in the visitor's browser with the visitor's model settings. The brain job never
sees anything a visitor typed: it merges only Pic's own journal entries, buildings and
trips into the public `state/pic_state.json`. More detail is in [SECURITY.md](SECURITY.md).

## License

Apache License 2.0. See `LICENSE` and `NOTICE` for third-party parts.
