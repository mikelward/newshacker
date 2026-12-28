# Install & setup

## Prerequisites

- Node.js `^24.11.0` (the `engines` in `package.json`). Node 24 is the active LTS line ("Krypton"); 22 was dropped when the floor moved up, and 20 went earlier because the React Compiler build tooling (`@rolldown/plugin-babel`) requires Node `>=22.12`.
  - The **minor** floor is not cosmetic: Babel 8 — which the React Compiler runs through — declares `engines.node: "^22.18.0 || >=24.11.0"`, so 24.0–24.10 are genuinely unsupported and would be refused outright under `engine-strict`.
  - The range is capped at one **major** rather than left open-ended because Vercel picks its function runtime from `engines.node`; an open range would let production drift onto a newer major than CI runs.
  - `.nvmrc` stays at the bare major `24`, which resolves to the newest 24.x — currently well above the floor. Don't "tighten" it to `24.11`: `actions/setup-node` reads it as *24.11.x specifically*, which would pin CI to an older minor and stop picking up 24 patch releases. `engines` is the support declaration; `.nvmrc` is just "install the latest of this line". Moving to the next LTS means bumping both.
- npm
- Git

Local and CI setups install Node however they normally would. **Claude Code on the web** provisions it automatically: `.claude/hooks/session-start.sh` reads the major from `.nvmrc`, fetches the newest release of that line from nodejs.org, and puts it first on `PATH` — otherwise web sessions would run the sandbox's own Node and produce green results on a runtime neither CI nor Vercel uses. Cost and reliability (rule 11): nodejs.org is free and unmetered with no account or key, so **$0/month** with no paid threshold; per session that is one ~200 KB release-index request, with the ~50 MB tarball fetched only when the cache is cold or the pinned version moved. It adds nodejs.org to session startup, mitigated by failing open — an unreachable index keeps the cached toolchain and warns rather than aborting. Developer tooling only; nothing on the app's production path. Covered by `scripts/session-start-hook.test.ts`.

## Clone & install

```bash
git clone <repo>
cd newshacker
npm install
```

## Run the checks

```bash
npm test         # Vitest (run mode)
npm run lint     # ESLint
npm run typecheck
npm run build    # vite build
```

## Local development

Two options, depending on whether you need the `/api/*` serverless functions to run:

| Command | What runs | Use when |
|---|---|---|
| `npm run dev` | Vite dev server only | Iterating on UI/components. Any `fetch('/api/…')` call will 404. |
| `npx vercel dev` | Vite + `/api/*` serverless functions | You need `/api/summary` (or any future API route) to work. |

`npx vercel dev` will prompt you to link a Vercel project on first run. Accept the defaults.

## Environment variables

Put local values in `.env.local` at the repo root (git-ignored). On Vercel, set them in **Project → Settings → Environment Variables** and redeploy after any change.

| Name | Required | Applies to | What it's for |
|---|---|---|---|
| `GOOGLE_API_KEY` | Yes, for `/api/summary` and `/api/comments-summary` | Production + Preview (and locally if you use `vercel dev` and want live summaries) | Google AI Studio key used to call Gemini 2.5 Flash-Lite. Without it, the endpoints return `503 { "error": "Summary is not configured" }` and the UI shows "Could not summarize." |
| `JINA_API_KEY` | **Yes**, for `/api/summary` and the warm-summaries cron | Production + Preview | Jina Reader (`r.jina.ai`) key. `/api/summary` hits Jina to fetch article text before summarising; there is no server-side fallback. Without this, `/api/summary` returns `503 not_configured` and the cron's article track logs `skipped_unreachable`. (The raw-HTML fallback was removed — see TODO.md § "Article-fetch fallback" for rationale.) |
| `KV_REST_API_URL` + `KV_REST_API_TOKEN` *or* `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` | Yes for the shared summary cache | Production + Preview | Upstash Redis credentials. Vercel's Storage Marketplace auto-injects the `KV_REST_*` pair; a direct Upstash project uses `UPSTASH_REDIS_REST_*`. Either pair works; the handlers accept either. Without it, every request regenerates via Gemini (handler fails open for correctness, but you pay per-request). |
| `SESSION_SECRET` | **Yes** | Production + Preview | Key that signs the session cookie `/api/login` issues, so the server can tell its own cookies from hand-made ones. **You set this yourself**: any long random string (e.g. `openssl rand -hex 32`), a different value per environment is fine. If unset, sign-in returns `503` and every request reads as signed out (fail closed, with an error in the function log). Local `vercel dev` / tests fall back to a built-in dev-only key, so `.env.local` doesn't need it. Changing the value signs everyone out once. |
| `CRON_SECRET` | Yes for the warm-summaries cron | Production | Bearer token Vercel Cron sends with scheduled requests. **You set this yourself** — Vercel does not auto-generate it. Any long random string works (e.g. `openssl rand -hex 32`); save the value locally because Vercel's UI won't let you read it back. If unset, Vercel Cron fires with no `Authorization` header and the handler's fail-closed check returns 403 on every tick. See `CRON.md` for the full setup walkthrough. |
| `SUMMARY_REFERER_ALLOWLIST` | No | Production + Preview | Comma-separated list of hostnames allowed to call `/api/summary`. Overrides the default (`newshacker.app,hnews.app`). `localhost`, `127.0.0.1`, and any `*.vercel.app` subdomain are always allowed. |
| `SUMMARY_RATE_LIMIT_BURST` | No | Production + Preview | Cache-miss calls allowed per IP in a 10-minute window, shared across `/api/summary` and `/api/comments-summary`. Default `20`. Set to `0` or `off` to disable just the burst tier. Cached responses never count against this. |
| `SUMMARY_RATE_LIMIT_DAILY` | No | Production + Preview | Cache-miss calls allowed per IP in a 24-hour window, shared across the two summary endpoints. Default `200`. Set to `0` or `off` to disable just the daily tier. |
| `SUMMARY_MIN_SCORE` | No | Production + Preview | Minimum story score for on-demand + cron summary generation. Default `1` (i.e. the anti-abuse `score > 1` floor). Raise it — e.g. `100` — to throttle generation to only high-score stories during a cost spike. Blank/non-numeric falls back to `1`. Generation only; the feed's own `score > 1` visibility rule is unchanged. Takes effect on the next redeploy. |
| `SUMMARY_GENERATION_DISABLED` | No | Production + Preview | Kill switch. `1`/`true`/`yes`/`on` makes every new summary return `503 { "reason": "generation_disabled" }` before any Gemini/Jina call, and the cron skip its whole tick. **Cached summaries keep serving.** The blunt lever to stop a runaway bill without unsetting `GOOGLE_API_KEY`. Takes effect on the next redeploy. |
| `AXIOM_API_TOKEN` + `AXIOM_DATASET` | No, but required as a pair to populate the `/admin` analytics cards | Production + Preview | Axiom query API token and dataset name (the Vercel ↔ Axiom integration usually names it `vercel`). The `/api/admin-stats` handler issues APL queries against `https://api.axiom.co/v1/datasets/_apl?format=tabular`. The token needs **Query → CREATE** permission on that one dataset; everything else (Data, Ingest, org-level perms) should stay off. Without both vars set, the analytics section renders a "not configured" hint and skips the queries. The token value is never returned to the client. |
| `AXIOM_PROJECT_NAME` | No | Production + Preview | Vercel project name used to scope APL queries to this app's logs only. The Vercel ↔ Axiom integration ships logs from *every* accessible Vercel project into the same dataset, so without this filter `/api/admin-stats` would mix unrelated projects' lines into the rollups. Defaults to `newshacker` (matches CRON.md's APL templates). Override only if you've forked or renamed the Vercel project. |

Operating the scheduled cache warmer (`/api/warm-summaries`) — enabling it, verifying it, tuning the backoff knobs, disabling it — lives in its own playbook at `CRON.md`. Start there the first time you deploy.

### Getting a Google API key

1. Visit `aistudio.google.com/app/apikey` and sign in.
2. Click **Create API key**, pick or create a Google Cloud project.
3. Copy the key — you won't see it again.
4. Set a spend cap in Google Cloud Console → Billing → Budgets & alerts. Start low while you test.

### Sanity-check a key

```bash
curl -s -X POST \
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=$GOOGLE_API_KEY" \
  -H 'content-type: application/json' \
  -d '{"contents":[{"parts":[{"text":"Say hi in three words."}]}]}'
```

A successful response contains `candidates[].content.parts[].text`. `API_KEY_INVALID` means the key is wrong; `PERMISSION_DENIED` means the Generative Language API isn't enabled for the key's project.

### Getting an Axiom API token (for the `/admin` analytics dashboard)

The Vercel ↔ Axiom integration ships function logs into Axiom one-way; querying them back from `/api/admin-stats` needs an API token.

1. Visit `app.axiom.co` and sign in (or create an account — the free tier covers this project's volume).
2. **Settings → API tokens → New API token**. Give it a descriptive name (e.g. `newshacker-admin-stats`).
3. Under **Individual datasets**, expand the dataset the Vercel integration is shipping logs into (usually `vercel` — confirm in **Datasets**) and tick **Query → CREATE**. Optionally also tick **Query → READ**. Leave Data, Ingest, Trim, Vacuum, Virtual fields, and every Org-level permission unchecked.
4. Save and copy the token immediately — Axiom only shows it once.
5. Set `AXIOM_API_TOKEN` and `AXIOM_DATASET` (the dataset name) in Vercel (Production + Preview) and redeploy.

To verify the wiring, hit the endpoint directly:

```bash
curl -s -X POST 'https://api.axiom.co/v1/datasets/_apl?format=tabular' \
  -H "Authorization: Bearer $AXIOM_API_TOKEN" \
  -H 'content-type: application/json' \
  -d "{\"apl\": \"['$AXIOM_DATASET'] | take 1\"}"
```

A successful response includes `"format":"tabular"` and a `tables` array. `401` means the token is wrong or missing the Query permission; `404` usually means the dataset name is wrong.

### Getting a Jina API key

1. Visit `jina.ai/reader` and sign in.
2. Copy the API key from the dashboard. The free tier covers ~10M tokens/month, which is plenty for this project.
3. Set it as `JINA_API_KEY` in Vercel (Production + Preview) and in `.env.local` for `vercel dev`.

### Sanity-check a Jina key

```bash
curl -s "https://r.jina.ai/https://example.com/" \
  -H "Authorization: Bearer $JINA_API_KEY" \
  -H "X-Return-Format: markdown" | head
```

A successful response returns the article as markdown. `401` means the key is wrong or missing.

## Deploy

Pushing to the main branch (or opening a PR) deploys via Vercel's GitHub integration. After adding or changing any environment variable in the Vercel dashboard you must **redeploy** — existing deployments keep their original env snapshot.

## Troubleshooting

- **"Could not summarize. Summary is not configured."** — either `GOOGLE_API_KEY` or `JINA_API_KEY` is unset for the environment serving the request. Check the correct environment is ticked in Vercel, then redeploy.
- **`/api/summary` returns 403 `Forbidden`.** — The `Referer` header isn't on the allowlist. For local dev this means you're calling the function from somewhere other than `localhost`, a `*.vercel.app` preview, or a host in `SUMMARY_REFERER_ALLOWLIST`.
- **`npm run dev` returns 404 on `/api/summary`.** — Vite alone doesn't run serverless functions. Use `npx vercel dev` instead.
- **Cron-specific symptoms (no `warm-run` logs, unexpected Gemini spend, etc.).** — see `CRON.md` § "Troubleshooting".
