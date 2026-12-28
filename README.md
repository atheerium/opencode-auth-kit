# opencode-auth-kit

Part of the [Atheerium](https://atheerium.com) toolkit.

Turn "add a provider-auth plugin to OpenCode / Magpie" into a 20-minute job.

`opencode-auth-kit` is a tiny, dependency-free TypeScript kit for building **OpenCode v1 / magpie
provider-auth plugins**: API-key and OAuth device-code sign-in, host-owned token storage with
locked refresh, model lists, and a quota helper. One real plugin ships with it as proof.

- [docs/HOWTO.md](docs/HOWTO.md) — ship a provider-auth plugin in 20 minutes
- [docs/RESEARCH.md](docs/RESEARCH.md) — the market, the plugin API, the plan we picked and why

## Usage (5 lines)

```ts
// src/index.ts
import { defineProviderAuth } from 'opencode-auth-kit'

export default defineProviderAuth({
  id: 'acme',
  label: 'Acme Coding Plan',
  auth: { type: 'api-key', env: ['ACME_API_KEY'], loginUrl: 'https://acme.example/keys' },
  baseUrl: 'https://api.acme.example/v1',
  models: [{ id: 'acme-coder-1', context: 200000 }],
  quota: { windows: ['5h', 'week'], fetch: async (token) => ({ windows: [{ label: '5h', usedPct: 12, resetAt: '2026-12-27T18:00:00Z' }] }) },
})
```

Or scaffold it:

```sh
npx create-opencode-auth-plugin acme --base-url https://api.acme.example/v1
# add --device-code for the OAuth device grant
```

Then in magpie:

```sh
magpie plugin add ./acme-auth
magpie plugin login acme
magpie quota
```

For OpenCode 1.x, add the plugin package/folder to `plugins` in `opencode.json(c)`.
Requires Node >= 20, ESM, TypeScript + tsup to build your plugin.

## What the kit does

| Piece | What you get |
|---|---|
| `auth: { type: 'api-key', env, loginUrl, placeholder }` | An `api` sign-in method, `auth.keysUrl`, provider `env`, and a loader that returns `{ baseURL, apiKey }`. Falls back to the first env var when no key is saved. |
| `auth: { type: 'device-code', clientId, deviceEndpoint, tokenEndpoint, scope }` | RFC 8628 device flow: `authorize()` returns the verification URL and instructions, `callback()` polls through `authorization_pending` / `slow_down` / expiry, and the result is saved by the host. |
| `models: [...]` or `models: { list, fetch }` | Static models in the `config` hook, plus an optional live per-account list through `provider.models`. Failures fall back to the static list. |
| `quota: { windows, fetch }` | magpie's `auth.usage` hook. `fetch(token)` returns `{ windows: [{ label, usedPct, resetAt, display?, spanSeconds? }], credits?, plan? }` or `undefined`; the kit maps `5h`/`day`/`week`/`month` to magpie windows with spans. |
| Token storage | The host's own store (magpie: `~/.config/magpie/plugin-auth.json`; OpenCode: `auth.json`). The kit never creates a token file. |
| Refresh | `auth.refresh` for magpie, refresh-in-`fetch` for OpenCode 1.x, one at a time through a lock file (and the host's `client.auth.lock` when present). 401s retry once after a forced refresh. |

Not in v0.1: OAuth PKCE (`oauth-pkce`), browser cookie import, OpenCode 2.x `Plugin.define`
bridges, GUIs, proxying, account pooling. See `docs/HOWTO.md` for the 20-minute walkthrough.

## Plugins built with the kit

| Plugin | Provider id | Signs in to | What it does |
|---|---|---|---|
| [`vercel-token-pass-auth`](plugins/vercel-token-pass-auth) | `vercel-token-pass` | Vercel Token Pass / Token Pass Plus (AI Gateway) | API-key sign-in, the 9 featured models with live catalog limits, 5-hour + monthly quota from `GET /v1/credits`, AI Gateway credit balance when no Token Pass is active. |

## Publishing a plugin (you publish; nothing here publishes for you)

1. Set `repository` (and `homepage`) in the plugin's `package.json` to your GitHub repo.
2. `npm run build && npm test`
3. `npm publish` from the plugin folder (`plugins/<plan>-auth`).
4. **Get it listed in Magpie:** keep the plugin in your own GitHub repository and give that
   repository the **`magpie-plugin` topic**. Magpie's Plugins page lists it within minutes under
   "Unofficial, on GitHub", under your name. Do **not** open a PR against
   `magpie-community/plugins/registry.json`: since 2026-12-18 that repo lists only its own
   `packages/` (issue #2727) and closes PRs that add outside plugins. Tag your repo instead
   (`github.com/<owner>/<repo>` → Settings → Topics → `magpie-plugin`).
5. If the plugin lives in a folder of a larger repo (like this one), add a `magpie-plugin.json`
   at the repo root that names the folder, e.g. `{"path": "plugins/vercel-token-pass-auth"}`,
   and publish the package to npm with `repository` naming the repo. Magpie then reads that
   folder's `package.json`, entry and README, and installs the package from npm.
6. npm search on magpie's Plugins page also finds any package whose name or keywords include
   `magpie` / `magpie-plugin`, `opencode`, and `auth` / `plugin` / `provider` — keep those
   keywords.

## Repository layout

```
packages/opencode-auth-kit/   the kit (library + create-opencode-auth-plugin CLI)
plugins/vercel-token-pass-auth/   the proof plugin
docs/RESEARCH.md              Step 0: market, plugin API, candidates, pick
docs/HOWTO.md                 20-minute walkthrough
SPEC.md                       the brief and Status
```

## Gate

```sh
npm run typecheck && npm test && npm run build
```

All tests use local mock HTTP servers and fixtures: no real network, no real credentials.

## License

MIT
