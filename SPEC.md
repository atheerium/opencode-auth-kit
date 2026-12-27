# opencode-auth-kit — spec

**Mission.** A small kit that turns "add a provider-auth plugin to OpenCode / Magpie"
into a 20-minute job — plus one real provider plugin shipped with it as proof.

- npm names: `opencode-auth-kit` (free, checked 2026-12-27) + `plugins/<plan>-auth`
- Idea rank: **3 of 10** in the npm lane (index: `~/dev/personal/NPM-LANE.md`)
- Repo: local-only, pnpm/npm workspaces, Node >= 20, TypeScript

## Why this exists

On npm the biggest third-party OpenCode packages are all **provider-auth plugins**
(measured 2026-12-27, last 30 days):

| package | downloads/mo |
|---|---|
| `@magpie-community/opencode-workbuddy-auth` | 2.06M (0 in September) |
| `opencode-gitlab-auth` | 1.05M |
| `opencode-poe-auth` | 1.05M |
| `@magpie-community/opencode-trae-auth` | 512k |
| `@magpie-community/opencode-zcode-auth` | 474k |
| `@magpie-community/opencode-grok-auth` | 127k |
| long tail (~50 more) | 1k–50k |

The Magpie plugin registry (`github.com/magpie-community/plugins`, `registry.json`)
holds 163 community plugins, 66 of them provider auth. Hits are winner-take-all and
each shot is 1–3 days of work. The winning move is volume of cheap shots — so build
the kit once, then ship plugins fast.

## Step 0 — research (do this before writing code)

1. Fetch `raw.githubusercontent.com/magpie-community/plugins/main/registry.json` (or
   via `gh api`) and list the 66 provider plugins with their downloads
   (`api.npmjs.org/downloads/point/last-month/<pkg>`).
2. Read the source of 2–3 of the top plugins (npm tarball or GitHub) to learn the
   exact plugin API: how a provider is registered, how auth is stored, how the quota
   is exposed.
3. Read OpenCode's current plugin + provider docs.
4. Find 2–3 plans that are popular and poorly served (recently launched plans, plans
   whose plugin is stale/broken, issues asking "support X"). Write
   `docs/RESEARCH.md` with the candidates, the evidence, and your pick.
   Do not pick a target that requires bypassing a provider's paywall or ToS.

## v0.1 — build exactly this

### The kit (`packages/opencode-auth-kit`)

    import { defineProviderAuth } from 'opencode-auth-kit'

    export default defineProviderAuth({
      id: 'acme',                     // provider id used by opencode/magpie
      label: 'Acme Coding Plan',
      auth: { type: 'api-key', env: ['ACME_API_KEY'], loginUrl: 'https://...' },
      // or: { type: 'device-code', clientId, deviceEndpoint, tokenEndpoint, scope }
      baseUrl: 'https://api.acme.dev/v1',
      models: [{ id: 'acme-coder-1', context: 200000 }],
      quota: { windows: ['5h', 'week'], fetch: async (token) => ({ windows: [...] }) },
    })

- flows in v0.1: `api-key` and `device-code` (OAuth device grant). `oauth-pkce` and
  `cookie-import` only if trivial.
- token storage: follow whatever the plugin API already does (do not invent a second
  token store); refresh with a lock file so two agents don't double-refresh.
- `quota.fetch` helper: returns `{ windows: [{ label, usedPct, resetAt }], credits? }`
  or `undefined` when the plan has no quota API.
- `create-opencode-auth-plugin <id>` — one command that writes a working plugin
  skeleton (package.json, index.ts, README, tsconfig, test) in a new folder.
- Tests: the `defineProviderAuth` object is normalised correctly; device-code flow
  against a local mock HTTP server (no real network in tests).

### The proof (`plugins/<plan>-auth`)

One real plugin for the plan picked in Step 0. It must at minimum: authenticate,
list models, appear in OpenCode's model list, and read the quota if one is published.

## Out of scope for v0.1

No GUI, no proxy, no account pooling, no key sharing, no multi-provider router.

## Rules (non-negotiable)

- Local only: no `npm publish`, no `git push`, no GitHub repo creation, no posts.
  The user publishes.
- **Never store real credentials in the repo**, never print tokens, never log headers.
- Respect provider terms: only official/public endpoints; no scraping a paid plan to
  bypass it.
- Dependencies: none in the kit except what the plugin API itself requires.
  TypeScript, `tsup`, ESM.
- Gate before every commit: `npm run typecheck && npm test && npm run build`.
- Do not touch anything outside this directory. Git: local `main`, Conventional Commits.
- Read `docs/RESEARCH.md` evidence before choosing anything; if the research is
  inconclusive, say so in Status and ship the kit with a trivial example provider.

## Definition of done (v0.1)

- Kit builds and its tests pass; the example plugin builds and loads in a local test.
- `docs/RESEARCH.md` (candidates + pick + why), `docs/HOWTO.md` ("ship a provider auth
  plugin in 20 minutes"), README with a 5-line usage and the plugin list.
- README says how a plugin is published (`npm publish` by the user) and how it gets
  listed in the Magpie registry (the topic/PR they require).

## How this wins

Every plugin you ship is one lottery ticket in a market where the top ticket is 2M
downloads/month. The kit makes each ticket cost a day instead of a week, and other
provider-plugin authors can depend on it (which also counts downloads).

## Status (update after each working session)

- v0.1: **done** on 2026-12-27 (local only; nothing published, pushed or posted).
  - Research: `docs/RESEARCH.md` — 66 provider plugins with npm downloads, the v1/OpenCode 2
    plugin APIs, candidates (Vercel Token Pass, dl.new, Otari, Cerebras Code) and the pick.
  - Kit: `packages/opencode-auth-kit` — `defineProviderAuth`, `api-key` and RFC 8628
    `device-code` flows (pending/slow_down/expired/denied), host-owned token storage with
    refresh through `auth.refresh` + a lock file (+ `client.auth.lock`) and 401 retry,
    optional live `models.fetch`, `quota.fetch` → magpie usage windows, and the
    `create-opencode-auth-plugin <id>` CLI (`--device-code`). Zero runtime dependencies.
  - Proof: `plugins/vercel-token-pass-auth` — provider id `vercel-token-pass`, API-key
    sign-in, 9 featured Token Pass models with live catalog limits, 5-hour + monthly quota
    and plan tier from `GET /v1/credits`, AI Gateway credit balance when no Token Pass.
  - Docs: `README.md` (5-line usage, plugin list, publish + `magpie-plugin` topic listing),
    `docs/HOWTO.md` (20-minute walkthrough), package/plugin READMEs.
  - Tests: 28 kit tests (normalisation, api-key hooks, device-code against a local mock OAuth
    server, refresh lock, stale/timeout lock, CLI, and the generated skeleton building and
    passing its own test against workspace deps) + 13 plugin tests against a local mock
    gateway. Gate green: `npm run typecheck && npm test && npm run build` (41 tests, 0 fail).
  - Not verified (no credentials, local only): live Vercel Token Pass key against
    `https://ai-gateway.vercel.sh/v1` (`magpie provider test`, `magpie quota`, a real
    `/responses` chat), real OpenCode 1.x/magpie loading in a sandbox (magpie is not
    installed here), and the generated CLI skeleton after a real `npm install` (the kit is
    not on npm yet; the skeleton build test symlinks this workspace's `node_modules`).
    OpenCode 2.x `Plugin.define` bridge, `oauth-pkce` and `cookie-import` are out of v0.1.
  - Next: publish `opencode-auth-kit` and `vercel-token-pass-auth` to npm (user), add
    `repository` + `magpie-plugin` topic, verify with a real key, then build the next
    ticket (dl.new via its custom device flow, Otari) and add an OpenCode 2 bridge.
