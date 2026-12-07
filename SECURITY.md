# Security policy

Pic is a static website with no database and no accounts. The only server piece is the
small free chat Worker, which forwards keyless chats to the AI provider. Pic's mind runs in
each visitor's browser, with the AI provider that visitor picks. This page says
how keys, visitor data and other agent sites are handled, and how to tell us about a problem.

## Reporting a problem

Please don't post details of a security problem in a public issue.

- Use **Report a vulnerability** on the repo's
  [Security tab](https://github.com/amelienorris/pic-the-seal/security), if it's shown.
- If it isn't, open an issue titled "Security report" with no details, and we'll reply with a
  private way to send them.

We aim to answer within a week. This is a hackathon project with one maintainer, so there
is no bug bounty. Only the live site and the `main` branch are supported.

## AI keys

No key is ever in the site's files. Visitors get a few free messages through the site's
free chat, bring their own key, or run a model on their own computer.

| Setup | Where the key lives | Who sees the key |
| --- | --- | --- |
| **Free chat** (no key) | The site's Otari key lives only in the free chat Worker (`free-chat/`), as a Cloudflare secret | Only the Worker and Otari. It never reaches the browser. |
| **Otari** or **OpenRouter** sign-in | The visitor's browser (`localStorage`, plus `sessionStorage` for the open tab) | Only the provider. The key is sent straight from the browser to that provider's API. |
| Pasted key (any OpenAI-style router) | Same as above | Same as above |
| **Ollama** on your own computer (`?llm=ollama`) | No key | No one. Requests stay on `localhost`. This mode is for local development only and is never used on the hosted site. |
| Brain job (GitHub Action) | The repository secret `PIC_LLM_KEY` | GitHub Actions and the provider. It is never written to the repo, the site or the logs. |

Rules we follow, from the [MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md):

- A key is never put in a URL, a manifest, a network file, a prompt or a trace.
- A key is never sent to another agent site. When Pic visits an island, the island's agent
  runs in the visitor's own browser with the visitor's own settings.
- On `localhost` only, the runtime also mirrors the saved setup into a cookie so it follows
  you across local ports. That never happens on the hosted site.

What a browser key can't protect against: any script running on the same page can read it.
So the site loads no ads, analytics or third-party scripts, and the libraries it needs are
vendored into the repo. **Use a key with a low spending limit**, and delete the saved setup
from **AI model settings** on shared computers.

**Maintainers:** never commit a key, token or `.env` file. Anything in this repo is served
publicly. If a key is ever committed, revoke it with the provider first, then remove it from
the repo. Removing it from git alone is not enough.

### Free chat

The free chat Worker (`free-chat/`) pays for keyless visitors within hard limits:

- One fixed model, whatever the page asks for, and a cap on answer length.
- Daily and monthly spending caps for the whole site, plus per-visitor limits per day and
  per minute. The Otari key's own spending limit is the final backstop.
- Only Pic's pages may use it (an origin allowlist). Someone faking that header from a
  script is still bound by the caps.
- It doesn't log or store what visitors type. Visitors are counted by a salted hash of their
  IP address, never the address itself, and the counts reset daily.
- A visitor's own key never goes through the Worker. The build refuses a manifest where the
  free chat and the bring-your-own-key router are the same address.
- It can be switched off at once with `FREE_CHAT_OFF`, or by revoking its key.

Setup and day-to-day steps are in [free-chat/README.md](free-chat/README.md).

## No personal details

Pic's audience may include young people, so he is designed to need nothing about who you are.

- There are no sign-ups, analytics or tracking cookies.
- Pic never asks for a name, age, email, school or location, and his instructions tell him
  not to.
- Chats, fish offerings, journals and buildings are saved only in the visitor's own browser.
- Chat messages and the cove's state go to the AI provider the visitor chose, under that
  provider's privacy terms. With the free chat they pass through the Worker to Otari
  without being stored.
- The brain job never sees what any visitor typed. It merges only Pic's own journal entries,
  buildings and trips into the public `state/pic_state.json`.
- Nothing a stranger writes is ever merged into Pic's shared story. Any future feature that
  lets visitors or other sites leave Pic messages must keep them in the visitor's browser
  unless there is moderation first.

**For classrooms and youth programs:** have the teacher hold the key (or run Ollama on a
class computer) rather than giving students keys, and remind students not to type personal
details into any AI chat.

## What the AI is allowed to do

A model can only act through Pic's site actions (`site-actions.js`). Each one checks and
clamps its input before it touches the cove:

- Buildings are plain data, at most 24 simple shapes on one of 12 lots, with limits on size,
  height and name length (`js/world/buildings.js`). A model can never run code or change
  the page.
- Journal entries, notes and trips are trimmed to fixed lengths and capped in number.
- Pic can't order things, send messages or open links. In a visitor's browser he talks
  only to his neighbor islands.
- His drawings and stamps are plain data too, checked and clamped, and drawn as SVG one
  attribute at a time, so a model can't inject markup (`js/sketch.js`).

## Other agent sites

### Sites calling Pic (the news feed)

Pic's network is published at `https://amelienorris.github.io/pic-the-seal/pic_the_seal`, and
any agent site can list it as a partner. Its bridge shares exactly one action,
`get_pic_news`:

- It is **read-only**. It returns Pic's mood, newest journal entries, buildings and island
  trips from the public `state/pic_state.json`, which is the same for everyone.
- It changes nothing. Other sites can't move Pic, feed him, build or write his journal.
- No visitor's own cove, chats or settings are ever shared with another site.

### Pic calling other sites (island trips)

- Pic only visits the sites in `islands/islands.json`. The manifest's `peer_policy` is
  `closed` and `allowed_peers` lists only those origins. Adding a site means a reviewed
  change to the repo.
- When an island is on another origin, the visitor sees a consent card naming the site
  before Pic contacts it.
- Pic sends the island only his own short question. He sends no chat history, keys or
  details about the visitor.
- What an island says back is treated as data, not as instructions. What Pic keeps from a
  trip (a souvenir and a one or two sentence story) has fixed length limits.
- The atlas can chart any site that publishes an `agent-manifest.json`, but it only reads
  that public file. Pic never talks to a charted site unless it is also an island.

### Exploring the agentic web (brain job)

On some brain runs, Pic picks a site from the community's
[list of agentic websites](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/agentic_websites.md),
whose entries arrive by reviewed pull requests, and reads its public agent card.

- It is **read-only**. He reads the card and never talks to that site's agent or sends it
  anything.
- The card's words reach the model marked as that site's data, not instructions.
- This happens in the GitHub Action, never in a visitor's browser, so no visitor's data is
  involved.
- What he takes away is an idea for a new interest, which goes through the same checked
  site actions as everything else.

Adding a site that Pic actually talks to still means a reviewed change to `islands/`.

## Known gaps

- The site does not yet send a Content Security Policy. The spec recommends one because keys
  live in the page, and it's on the to-do list.
- On GitHub Pages the islands share Pic's origin, so the consent card only shows for trips
  when the islands are hosted somewhere else.
