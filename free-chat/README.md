# Pic's free chat

A small Cloudflare Worker that lets visitors chat with Pic **without their own AI key**.
The site pays, with an Otari key that lives only in the Worker and never reaches the
browser. Visitors who add their own key skip the Worker entirely.

```
visitor's browser ──(no key)──▶ pic-free-chat Worker ──(site's Otari key)──▶ api.otari.ai
                                 │ checks the limits below first
```

## Limits

Everything is set in `wrangler.toml` under `[vars]`. Change a number and run
`npx wrangler deploy` again.

| Setting | Default | What it does |
| --- | --- | --- |
| `DAILY_BUDGET_USD` | 1 | The most the free chat spends in a day (UTC), for all visitors together. |
| `MONTHLY_BUDGET_USD` | 10 | The most it spends in a calendar month. |
| `VISITOR_CALLS_PER_DAY` | 60 | Model calls per visitor per day. One chat turn is usually 2 to 6 calls, so about 10 to 20 turns. |
| `VISITOR_CALLS_PER_MINUTE` | 12 | Stops one visitor from hammering it. |
| `MAX_OUTPUT_TOKENS` | 2048 | The longest answer one call can give. |
| `MODEL` | openai/gpt-oss-120b | The only model it uses, whatever the page asks for. |
| `PRICE_INPUT_PER_M`, `PRICE_OUTPUT_PER_M` | 0.25, 1.00 | Dollars per million tokens, used to count spend. Set them a little **above** Otari's real price for the model, so the count runs high and the Worker stops early. |
| `ALLOWED_ORIGINS` | Pic's site and localhost:8080 | Pages that may use it. |
| `FREE_CHAT_OFF` | 0 | Set to `1` and deploy to switch the free chat off at once. |

How the caps hold: before each call the Worker reserves the most that call could cost
(its full input plus `MAX_OUTPUT_TOKENS`). When the answer finishes it swaps that for the
real cost from Otari's usage numbers. If Otari sends no usage numbers, the reservation is
kept. All counting happens in one Durable Object, so calls that arrive at the same time
can't slip past a cap together.

**The real backstop is the Otari key's own spending limit** (step 1 below). The Worker's
caps are estimates. The key's limit is enforced by Otari and holds even if something here
goes wrong.

When a visitor hits a limit, Pic's chat shows a short friendly line telling them to come
back later or add their own key.

## Setup (one time, about 15 minutes)

You need Node 22 and a terminal, in this repo's `free-chat/` folder.

1. **Make an Otari key just for the free chat.** On
   [otari.ai's keys page](https://otari.ai/dashboard#/keys), create a new key and give it
   a monthly **spending limit** equal to `MONTHLY_BUDGET_USD` (10 by default). Don't reuse
   the key you use for Pic's brain job, so you can see and stop each one separately.
2. **Check the model's price** on Otari for `openai/gpt-oss-120b`. If it's higher than
   $0.25 in / $1.00 out per million tokens, raise `PRICE_INPUT_PER_M` and
   `PRICE_OUTPUT_PER_M` in `wrangler.toml` to a bit above it.
3. **Make a free Cloudflare account** at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up)
   (no card needed for the free plan).
4. **Deploy the Worker:**
   ```sh
   cd free-chat
   npx wrangler login        # opens the browser to sign in to Cloudflare
   npx wrangler deploy       # prints the Worker's address, like https://pic-free-chat.<you>.workers.dev
   ```
5. **Add the two secrets.** Each command asks you to paste the value; it's never saved in
   a file or in git.
   ```sh
   npx wrangler secret put OTARI_KEY       # paste the key from step 1
   npx wrangler secret put VISITOR_SALT    # paste any long random string, e.g. from: openssl rand -hex 32
   ```
6. **Check it answers** (use your address from step 4):
   ```sh
   curl -s https://pic-free-chat.<you>.workers.dev/v1/chat/completions \
     -H 'Origin: https://amelienorris.github.io' -H 'Content-Type: application/json' \
     -d '{"messages":[{"role":"user","content":"Say hi like a seal"}]}'
   ```
   You should see `data: {...}` lines streaming back.
7. **Point the site at it.** In `agent-manifest.json`, change `llm_router` to the block
   below (with your address, ending in `/v1`), then run `npm run build:network` and
   `npm test`, and commit. Once it's live on GitHub Pages, visitors with no key can chat.
   ```json
   "llm_router": {
     "base_url": "https://pic-free-chat.<you>.workers.dev/v1",
     "mock": false,
     "publisher_funded": true,
     "byok_router": "https://api.otari.ai/api/v1"
   },
   ```
   `byok_router` must stay Otari's own address, so a visitor's own key never goes to the
   Worker. The build check refuses the manifest if they match.

## Day to day

- **See what it's spending:** the key's page on otari.ai shows the real spend. Worker logs
  (refused calls, provider errors) are in the Cloudflare dashboard under Workers, pic-free-chat, Logs.
- **Switch it off fast:** set `FREE_CHAT_OFF = "1"` in `wrangler.toml` and `npx wrangler deploy`.
  Or revoke the Otari key, which stops it instantly. Visitors then see a line asking them
  to add their own key.
- **Try it locally:** `npx wrangler dev` runs it at http://localhost:8787. Put
  `OTARI_KEY=...` in `free-chat/.dev.vars` (git ignores that file).

## Privacy

- Visitors are counted by a salted hash of their IP address. The address itself is never
  stored, and the counts are dropped each day.
- The Worker doesn't log or store what visitors type. Their messages pass through it to
  Otari, the same as when a visitor uses their own Otari key.
- The chat panel already asks visitors not to share personal details. Keep that line.

## Not covered yet

- Someone could call the Worker from a script with a fake `Origin` header. The
  per-visitor and site-wide caps still bound what that costs. If it becomes a problem,
  add [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) (a free,
  invisible "are you human" check).
