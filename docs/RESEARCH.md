# Research (Step 0) — 2026-12-27

Everything below was checked on 2026-12-27 against the live sources listed. Nothing here
depends on a private account: no sign-ins were made and no credentials were used.

## 1. The provider-plugin market

Sources:

- `https://raw.githubusercontent.com/magpie-community/plugins/main/registry.json` — 163
  entries; 66 have no `kind`, i.e. they are provider plugins (the rest: 34 agent, 29
  middleware, 23 page, 11 tools).
- `https://api.npmjs.org/downloads/point/last-month/<pkg>` for each of the 66. 17 packages
  report downloads; 49 report 0 or are not on npm (404 — several community packages merged
  recently are served from the repo's `dist` branch rather than npm, see
  magpie-community/plugins#2434).
- Top sources read: `@magpie-community/opencode-workbuddy-auth@0.2.91`,
  `@magpie-community/opencode-zcode-auth`, `@magpie-community/opencode-grok-auth@0.2.18`,
  `opencode-gitlab-auth@3.0.0`, `opencode-poe-auth@0.0.6`.
- Docs: `https://opencode.ai/docs/plugins/`, `https://opencode.ai/docs/build/plugins/`,
  `https://opencode.ai/docs/providers/`, and the provider-plugin reference at
  `https://usemagpie.ai/docs/plugins`.

### The 66 provider plugins and last-30-day npm downloads

| # | package | downloads/mo | provider ids |
|---|---|---:|---|
| 1 | `@magpie-community/opencode-workbuddy-auth` | 2,060,282 | workbuddy, workbuddy-ai |
| 2 | `@magpie-community/opencode-qoder-auth` | 563,705 | qoder, qoder-cn, qoder-team, qwenwork, qwenwork-intl, qwenwork-enterprise |
| 3 | `@magpie-community/opencode-trae-auth` | 511,849 | trae-cn, trae-global |
| 4 | `@magpie-community/opencode-zcode-auth` | 474,478 | zcode |
| 5 | `@magpie-community/opencode-cursor-auth` | 350,990 | cursor |
| 6 | `@magpie-community/opencode-kiro-auth` | 235,017 | kiro |
| 7 | `@magpie-community/opencode-zen-free-auth` | 154,825 | opencode-zen-free |
| 8 | `@magpie-community/opencode-grok-auth` | 127,084 | grok |
| 9 | `@magpie-community/opencode-agy-tui-auth` | 114,823 | agy-tui |
| 10 | `@magpie-community/opencode-minimax-auth` | 105,687 | minimax-code, minimax-code-global |
| 11 | `@magpie-community/opencode-devin-auth` | 73,509 | devin |
| 12 | `@magpie-community/opencode-commandcode-auth` | 68,121 | commandcode-plan |
| 13 | `@magpie-community/opencode-opendesign-auth` | 56,798 | opendesign |
| 14 | `@magpie-community/opencode-factory-auth` | 32,046 | factory |
| 15 | `@magpie-community/opencode-cline-auth` | 20,526 | cline |
| 16 | `@magpie-community/opencode-mimo-auth` | 10,266 | mimo-app |
| 17 | `@magpie-community/opencode-zed-auth` | 9,126 | zed |
| 18 | `@magpie-community/inferyard` | 0 or not on npm | inferyard |
| 19 | `@magpie-community/magpie-magnific-api` | 0 or not on npm | magnific |
| 20 | `@magpie-community/opencode-agnes-auth` | 0 or not on npm | agnes, agnes-cn |
| 21 | `@magpie-community/opencode-agnes-code-auth` | 0 or not on npm | agnes-code, agnes-code-cn |
| 22 | `@magpie-community/opencode-agy-cli-auth` | 0 or not on npm | agy-cli |
| 23 | `@magpie-community/opencode-astudio-auth` | 0 or not on npm | astudio |
| 24 | `@magpie-community/opencode-atomcode-auth` | 0 or not on npm | atomcode |
| 25 | `@magpie-community/opencode-autoclaw-auth` | 0 or not on npm | autoclaw, autoclaw-cn |
| 26 | `@magpie-community/opencode-bailucode-auth` | 0 or not on npm | bailucode |
| 27 | `@magpie-community/opencode-catpaw-auth` | 0 or not on npm | catpaw |
| 28 | `@magpie-community/opencode-cloudflare-workers-ai-auth` | 0 or not on npm | cloudflare-workers-ai |
| 29 | `@magpie-community/opencode-codearts-auth` | 0 or not on npm | codearts, officeace |
| 30 | `@magpie-community/opencode-colab-auth` | 0 or not on npm | colab |
| 31 | `@magpie-community/opencode-comate-auth` | 0 or not on npm | comate |
| 32 | `@magpie-community/opencode-copilot-auth` | 0 or not on npm | github-copilot |
| 33 | `@magpie-community/opencode-deveco-auth` | 0 or not on npm | deveco |
| 34 | `@magpie-community/opencode-doubao-work-auth` | 0 or not on npm | doubao-work |
| 35 | `@magpie-community/opencode-elevenlabs-auth` | 0 or not on npm | elevenlabs |
| 36 | `@magpie-community/opencode-gcp-ai-auth` | 0 or not on npm | gcp-ai |
| 37 | `@magpie-community/opencode-gemini-acp-auth` | 0 or not on npm | google-ai-plan |
| 38 | `@magpie-community/opencode-gemini-decision-auth` | 0 or not on npm | gemini-decision |
| 39 | `@magpie-community/opencode-gemini-web-auth` | 0 or not on npm | gemini-web |
| 40 | `@magpie-community/opencode-gumloop-auth` | 0 or not on npm | gumloop |
| 41 | `@magpie-community/opencode-inkstone-auth` | 0 or not on npm | intern-inkstone |
| 42 | `@magpie-community/opencode-joycode-auth` | 0 or not on npm | joycode |
| 43 | `@magpie-community/opencode-kimi-work-auth` | 0 or not on npm | kimi-work |
| 44 | `@magpie-community/opencode-loomy-auth` | 0 or not on npm | loomy |
| 45 | `@magpie-community/opencode-mclaw-auth` | 0 or not on npm | mclaw |
| 46 | `@magpie-community/opencode-meoo-auth` | 0 or not on npm | meoo |
| 47 | `@magpie-community/opencode-minimax-design-auth` | 0 or not on npm | minimax-design, minimax-design-global |
| 48 | `@magpie-community/opencode-mistral-vibe-auth` | 0 or not on npm | mistral-vibe |
| 49 | `@magpie-community/opencode-mobook-auth` | 0 or not on npm | mobook |
| 50 | `@magpie-community/opencode-nous-auth` | 0 or not on npm | nous-portal |
| 51 | `@magpie-community/opencode-omp-pass-auth` | 0 or not on npm | omp-pass |
| 52 | `@magpie-community/opencode-openai-decisions-auth` | 0 or not on npm | openai-decisions |
| 53 | `@magpie-community/opencode-orcaterm-auth` | 0 or not on npm | orcaterm |
| 54 | `@magpie-community/opencode-qwen-token-plan-cookie-auth` | 0 or not on npm | qwen-token-plan-cookie |
| 55 | `@magpie-community/opencode-raccoon-auth` | 0 or not on npm | raccoon |
| 56 | `@magpie-community/opencode-river-auth` | 0 or not on npm | river |
| 57 | `@magpie-community/opencode-sakana-auth` | 0 or not on npm | sakana |
| 58 | `@magpie-community/opencode-sap-aicore-auth` | 0 or not on npm | sap-aicore |
| 59 | `@magpie-community/opencode-sensenova-auth` | 0 or not on npm | sensenova-token-plan |
| 60 | `@magpie-community/opencode-stepcode-auth` | 0 or not on npm | stepcode |
| 61 | `@magpie-community/opencode-stepfun-studio-auth` | 0 or not on npm | stepfun-studio |
| 62 | `@magpie-community/opencode-sub2api-account-auth` | 0 or not on npm | sub2api-account |
| 63 | `@magpie-community/opencode-subq-auth` | 0 or not on npm | subq |
| 64 | `@magpie-community/opencode-tabbit-auth` | 0 or not on npm | tabbit |
| 65 | `@magpie-community/opencode-v0-auth` | 0 or not on npm | v0 |
| 66 | `@magpie-community/opencode-warp-auth` | 0 or not on npm | warp |

Top of the list matches the brief (`workbuddy` 2.06M; the brief's `opencode-gitlab-auth`
1.05M and `opencode-poe-auth` 1.05M are not in `registry.json` but are provider-auth plugins
too, and `qoder` + `trae` + `zcode` + `cursor` + `kiro` are the next tier at 235k–564k).

## 2. The plugin API as it actually is

There are two live plugin shapes. The provider-auth plugins that dominate npm use the
**v1 plugin-function shape**; OpenCode 2.x loads a newer `Plugin.define` shape and community
packages ship a small bridge (`opencode2.mjs`) for it.

### v1 shape (what this kit targets)

A package's entry exports an async function (or `export default { id, server }`) that is
called by OpenCode 1.x and by magpie:

```js
export const AcmeAuthPlugin = async ({ client, magpie }) => ({
  config: async (cfg) => { ... },
  auth: {
    provider: "acme",
    methods: [ ... ],
    async loader(getAuth) { ... },
    async refresh(auth) { ... },   // magpie only
    async usage(getAuth) { ... },  // magpie only
  },
  provider: {
    id: "acme",
    async models(provider, { auth }) { ... },
  },
  "chat.headers": async (input, output) => { ... },
})
```

- **Provider registration**: `auth.provider` is the provider id agents use
  (`<id>/<model>`). `config(cfg)` fills `cfg.provider[id]` with `name`, `npm` (AI SDK
  package, e.g. `@ai-sdk/openai-compatible`, `@ai-sdk/openai`, `@ai-sdk/anthropic`), `api`
  (base URL) and default `models`. Use `??=` so a user's config wins.
- **Model list**: `provider.models(provider, { auth })` returns the account's models keyed
  by id, usually spreading entries from `provider.models`; returning `provider.models`
  unchanged on failure tells magpie to keep its last list. Live limits/capabilities come
  from the vendor's own `/models`.
- **Sign-in methods**: `auth.methods` entries are either
  `{ type: "api", label, placeholder? }` (API key; magpie adds `auth.keysUrl` as the "Get a
  key" link) or `{ type: "oauth", label, authorize(inputs) }` returning
  `{ url, instructions, method: "auto", callback() }`, where `callback` resolves to
  `{ type: "success", refresh, access, expires, accountId? }` or `{ type: "failed", error }`.
  `prompts` adds questions before `authorize`.
- **Token storage**: the host owns the store. magpie keeps sign-ins in
  `~/.config/magpie/plugin-auth.json` (mode 600, same shape as OpenCode's `auth.json`); extra
  accounts live under `id#xxxxxx`. Plugins read with `getAuth()` and write with
  `client.auth.set({ path: { id }, body })` (replace) — no plugin keeps its own token file.
  magpie also offers `client.auth.lock({ path: { id } }, fn)` so two plugin hosts don't spend
  a rotating refresh token twice.
- **Refresh**: `auth.refresh(auth, provider)` (magpie >= 0.1.684, OpenCode ignores it) is
  run once at a time by magpie before expiry (`refreshLead`, default 5 min); the returned
  fields are merged into the saved sign-in. Under OpenCode 1.x the plugin must check expiry
  in `loader`'s `fetch`, refresh and save through `client.auth.set` (inside
  `client.auth.lock` when available). `workbuddy`, `zcode`, `grok` do refresh in `fetch`;
  `grok` refuses as `signIn: "expired"` when the vendor revokes it.
- **Quota**: `auth.usage(getAuth, provider)` is magpie's own hook (OpenCode ignores it). It
  returns `{ plan?, user?, balance?, error?, windows: [{ name, used (percent), resetsAt
  (ISO/epoch), span (seconds), display?, amount?, limit?, balance?, ... }], signIn? }`.
  Top plugins read the vendor's own quota API (e.g. `zcode` uses
  `/api/monitor/usage/quota/limit`, `workbuddy` `/billing/meter/get-user-resource-summary`).
- **Requests**: `loader(getAuth, provider)` runs once per account and returns
  `{ baseURL, apiKey?, headers?, fetch? }`; `fetch(input, init)` may add/rotate auth headers
  and is expected to return the vendor's `Response` as-is (streaming). A 401 normally marks
  the account; `X-Magpie-Sign-In: kept|expired|renewed` refines that.

### OpenCode 2 shape (not targeted in v0.1)

`@opencode/plugin@2.6.7` exposes `Plugin.define({ id, async setup(ctx) { ... } })`; provider
sign-in goes through `ctx.integration.transform(editor => editor.method.update({ ... }))`
(see `opencode-gitlab-auth@3.0.0`), and OpenCode core handles token storage and refresh.
The spec's `defineProviderAuth` shape maps to the v1 hooks above, which is what magpie runs
and what the 66 provider packages use. An OpenCode 2 bridge (`Plugin.define` wrapper) is a
follow-up, not v0.1.

## 3. Plan candidates

Criteria: a real subscription plan with an **official, documented API** usable with the
plan's own credentials; no paywall/ToS bypass; and missing or poorly served by an
installable package.

### Candidate A — Vercel Token Pass (ai-gateway.vercel.sh) — **PICK**

- **What**: Vercel's monthly coding plan on AI Gateway, $5/mo Token Pass and $20/mo Token
  Pass Plus, shared team allowance, 5-hour window on the $5 tier, 9 featured open-weight
  models (Kimi K3/K3.1 Pro, GLM 5.3/5.3 Flash/5.4, DeepSeek V4.1 Flash + snapshots, Amazon
  Ergo 1.0). Docs updated 2026-12-17:
  `https://vercel.com/docs/ai-gateway/token-pass`.
- **Official endpoints**: `https://ai-gateway.vercel.sh/v1` — `GET /v1/models` (public
  catalog; 574 models on 2026-12-27, all 9 featured ids present), `GET /v1/credits` with
  `Authorization: Bearer <api key>` returning `balance`, `total_used` and
  `token_pass: { granted?, remaining, resets_at, window: { limit, used, started_at,
  resets_at } | null }`. Documented at
  `https://vercel.com/docs/ai-gateway/sdks-and-apis/rest-api`.
- **Auth**: an AI Gateway API key (`vck_…`), including an optional "Restrict to Token Pass
  only" key. No browser automation, no cookies.
- **Evidence of demand / gap**: magpie-community/plugins#2753 (opened 2026-12-19 by
  @prnake): "Feature Request: Add Vercel Token Pass (ai-gateway.vercel.sh) provider
  plugin". Maintainer reply (yetone): a dedicated plugin "makes total sense"; the built-in
  `vercel` preset only shows a static Token Pass line, without the 5-hour bar, monthly
  progress, or curated models. There is a personal reference repo
  (`prnake/opencode-vercel-token-pass-auth`, 0 stars, tagged `magpie-plugin`) but it is
  **not published on npm** (`opencode-vercel-token-pass-auth` → 404, `vercel-token-pass-auth`
  → 404, not in registry.json, npm search finds nothing). So the plan has no installable
  package today.
- **Fit to the kit**: pure `api-key` flow; static curated model list + live catalog limits;
  quota from one documented JSON endpoint; package name `vercel-token-pass-auth` is free.

### Candidate B — dl.new (Directionally Local) — runner-up

- **What**: flat-rate router for open models, launched 2026-12-07, plans $3/$7/$20/$60 per
  month, weekly token budget reset Monday 00:00 UTC, DeepSeek V4.1 Flash / Kimi K3.1 / Hy4
  Flash / GLM 5.3 Flash. Docs: `https://dl.new/docs`, updated 2026-12-23.
- **API**: `https://api.dl.new/v1` (OpenAI-compatible, `/v1/responses`, `/v1/models`,
  `/v1/plans`, `/v1/usage`), plus an Anthropic-style base. The service is open source
  (`github.com/directionally-local/installer`, `services/free/src/app.ts`): device flow
  (`POST /v1/device/code`, `/v1/device/token`, `/v1/token/refresh`) and `GET /v1/usage`
  returning a weekly plan usage view. No plugin exists (GitHub search 0 results; not in
  registry.json); a models.dev PR (#15660) is open.
- **Why not picked for v0.1**: its device flow is a custom JSON flow (no `client_id`, no
  `scope`, JSON bodies), not the RFC 8628 device grant the kit's `device-code` flow
  implements, and `/v1/usage`'s exact response is documented only in the repo's internal
  web-API draft. Great target for v0.2 once the kit's device flow supports the custom
  variant (or via an API key).

### Candidate C — Otari (Mozilla.ai)

- **What**: Mozilla.ai's gateway subscription, invite wall dropped 2026-12-09, $10/mo Go
  ($30 usage) and $40/mo Pro ($120 usage), one API key, listed as compatible with OpenCode.
- **API**: OpenAI- and Anthropic-style endpoints at `https://api.otari.ai/api/v1` (EU:
  `eu.api.otari.ai`), `GET /api/v1/models`, API keys from the dashboard; `otari setup`
  writes OpenCode's config. No plugin in registry.json or npm search.
- **Why not picked**: newer/less clear usage-quota API for the subscription allowance; the
  kit's v0.1 quota helper would have less official material to target. Worth revisiting.

### Candidate D — Cerebras Code

- Popular and absent from the registry, but the plan is a daily token budget on an
  OpenAI-compatible endpoint and the public docs did not show a documented per-account
  usage endpoint in the time spent; mostly a plain provider key. Not picked.

### Not candidates

- Anything that drives a desktop app, scrapes a web UI, or reuses a browser cookie
  (`doubao-work`, `gemini-web`, `tabbit`, `qoder` browser sign-in, …): those violate the
  "official/public endpoints only" rule for this kit's proof.
- SubQ (already has `opencode-subq-auth`), Z.ai/GLM (zcode), Kimi (kimi-work), MiniMax,
  Qoder, TRAE, Cursor, Kiro, Copilot & co. (already in registry.json).

## 4. Pick and rationale

**Pick: Vercel Token Pass** → `plugins/vercel-token-pass-auth` (`vercel-token-pass-auth`,
provider id `vercel-token-pass`).

- Official plan (not a relay), official documented API, simple API-key auth, explicit open
  request in the community repo, and no installable package on npm today.
- It exercises every v0.1 part of the kit: `defineProviderAuth`, `api-key` method, static
  models + live catalog, quota helper with a 5-hour window plus a monthly/reset window and a
  credit balance when no Token Pass is active.
- No paywall bypass: API key issued by Vercel, calls only `ai-gateway.vercel.sh/v1`
  documented endpoints (`/models`, `/credits`); requests go through the same base URL with
  the user's own key.

## 5. Limits of this research

- Download counts are npm's last-30-day point for 2026-12-27; 49 of 66 return 0/404 and could
  be new or served from `dist` rather than npm. I did not measure magpie's own installer
  traffic.
- Vercel's `/v1/credits` docs sample omits `granted` while issue #2753 shows it; the proof
  plugin handles both (falls back to a `$remaining` display when `granted` is absent).
- No real Vercel account was used (rules: no credentials, no sign-ins); the proof is tested
  against local fixtures using the documented payloads. Live verification against a real
  Token Pass key is left to the user.
