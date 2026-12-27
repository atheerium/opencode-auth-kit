# Ship a provider-auth plugin in 20 minutes

This walks through building and testing a real OpenCode v1 / magpie provider plugin with
`opencode-auth-kit`. The same steps produced `plugins/vercel-token-pass-auth`.

## 0. What you need (2 min)

- Node >= 20, npm
- A provider plan whose **official** API you can call with the user's own credential
  (an API key or an OAuth device-code flow). Never scrape a web UI, drive a desktop app, or
  reuse a browser cookie: use only public/documented endpoints.
- For local testing: magpie (or just `node --test` for the mock tests).

Know these facts before you start (check the provider's docs):

1. Base URL and API protocol (`@ai-sdk/openai-compatible` for chat completions,
   `@ai-sdk/openai` for Responses, `@ai-sdk/anthropic` for Messages).
2. How sign-in works: API key page / env var, or device-code endpoints + client id + scope.
3. The plan's models and context limits.
4. Whether it publishes a quota endpoint, and its JSON shape. If it doesn't, omit `quota`.

## 1. Scaffold (1 min)

```sh
npx create-opencode-auth-plugin acme --base-url https://api.acme.example/v1 --label "Acme Coding Plan"
# or, for OAuth device sign-in:
npx create-opencode-auth-plugin acme --base-url https://api.acme.example/v1 --device-code
```

It writes `./acme-auth/` with `package.json`, `tsconfig.json`, `src/index.ts`, `README.md`
and `test/index.test.mjs`. Then:

```sh
cd acme-auth
npm install
npm test          # builds and runs the skeleton test
```

> The skeleton depends on `opencode-auth-kit` from npm. In this repo, run the CLI from the
> checkout (`node packages/opencode-auth-kit/dist/cli.js acme --dir /tmp`) and link the kit
> (or add the plugin under `plugins/` as a workspace, like the proof plugin).

## 2. Fill in the spec (8 min)

`src/index.ts` is one `defineProviderAuth({...})` call.

### API-key auth

```ts
auth: {
  type: 'api-key',
  env: ['ACME_API_KEY'],                          // fallback when no key is saved
  loginUrl: 'https://acme.example/keys',          // "Get a key" link (auth.keysUrl)
  placeholder: 'acme-…',
  label: 'Acme API key',                          // defaults to "<label> API key"
}
```

The kit adds an `api` sign-in method, provider `env`, and a loader returning
`{ baseURL, apiKey }`. The host stores the key; no token file is written.

### Device-code auth (RFC 8628)

```ts
auth: {
  type: 'device-code',
  clientId: 'acme-public-client',
  deviceEndpoint: 'https://auth.acme.example/oauth/device/code',
  tokenEndpoint: 'https://auth.acme.example/oauth/token',
  scope: 'openid profile offline_access',
  // audience: '...', extraParams: { resource: '...' }, pollIntervalMs: 5000, timeoutMs: 15*60_000
  // refreshLeadMs: 60_000, refresh: true
}
```

The kit posts `client_id` + `scope` (+ `audience`/`extraParams`) as form data, returns
`{ url, instructions, method: 'auto', callback }` from `authorize()`, and polls the token
endpoint (`grant_type=urn:ietf:params:oauth:grant-type:device_code`) through
`authorization_pending`, `slow_down`, `expired_token` and `access_denied`. On success the
host saves `{ type: 'oauth', access, refresh, expires, accountId? }`.

Refresh is automatic: magpie calls the `auth.refresh` hook; OpenCode 1.x refreshes inside the
loader's `fetch` when the token is near expiry (or on a 401, retried once). Both paths use a
lock file (`$TMPDIR/opencode-auth-kit/<id>.refresh.lock`, override `lockDir` in the spec) and
`client.auth.lock` when the host provides it, so two agents sharing one sign-in don't
double-refresh and burn a rotating refresh token.

### Models

```ts
models: [
  { id: 'acme-coder-1', name: 'Acme Coder 1', context: 200_000, output: 32_000, toolCall: true },
]
```

`id` is what configs and agents use (`acme/acme-coder-1`); use `apiId` when the id sent to
the API differs. Optional fields: `reasoning`, `input: ['text','image']`,
`cost: { input, output, cacheRead, cacheWrite }`, `variants`, `headers`, `disabled`.

For a live per-account list:

```ts
models: {
  list: [ /* static fallback, shown before sign-in */ ],
  fetch: async (token, { fetch }) => {
    const res = await fetch(`${BASE}/models`, { headers: { authorization: `Bearer ${token}` } })
    if (!res.ok) return undefined                    // fall back to list
    const body = await res.json()
    return body.data.map((m) => ({ id: m.id, name: m.name, context: m.context_window, output: m.max_tokens }))
  },
}
```

Returning `undefined` or throwing makes the kit return the static list, which tells magpie
to keep the list it already had.

### Quota

```ts
quota: {
  windows: ['5h', 'week'],
  fetch: async (token, { fetch }) => {
    const res = await fetch(`${BASE}/usage`, { headers: { authorization: `Bearer ${token}` } })
    if (!res.ok) throw new Error(`Acme answered HTTP ${res.status}`)
    const u = await res.json()
    return {
      plan: u.plan,
      windows: [
        { label: '5h', usedPct: u.five_hour.used_pct, resetAt: u.five_hour.resets_at },
        { label: 'week', usedPct: u.week.used_pct, resetAt: u.week.resets_at },
      ],
      // credits: { remaining: 12.4, unit: 'USD', text: '$12.40 credits left' },
    }
  },
}
```

Rules that matter:

- Return `undefined` when the plan has no quota API or has no active plan (magpie shows
  nothing). Omit `quota` entirely when there is no reader at all.
- `label: '5h'` becomes magpie window `"5 hours"` with `span: 18000`; `day`, `week` and
  `month` also get spans. Any other label is shown as written.
- Window fields: `label`, `usedPct` (0–100, >100 when overspent), `resetAt` (ISO string or
  epoch), plus optional `display`, `spanSeconds`, `amount`, `limit`, `unit`, `balance`,
  `balanceText`.
- `credits` (number or `{ remaining, unit?, text?, resetAt? }`) becomes a `Credits` wallet
  window. `plan`, `user`, `balance`, `error` pass through to magpie.
- On 401/5xx throw a short error; never include the token. The kit turns the throw into
  `{ error, windows: [] }`.
- The kit calls this as magpie's `auth.usage` hook (OpenCode 1.x ignores it), after renewing
  an expired device-code token if needed.

### Provider config

`id`, `label`, `baseUrl` are required; `npm` defaults to `@ai-sdk/openai-compatible`; static
`headers` are sent with every request. `config(cfg)` fills `cfg.provider[id]` only if the
user has not configured it. Pick an `id` that only you own: magpie renames a plugin provider
to `<id>-plugin` when the id is taken by a built-in/preset, and agents refer to models as
`<id>/<model>`.

## 3. Test locally, offline (4 min)

The skeleton test checks the config and auth hooks. Add tests for anything you filled in:

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import plugin from '../dist/index.js'

test('quota maps to magpie windows', async () => {
  const hooks = await plugin({})
  const usage = await hooks.auth.usage(async () => ({ type: 'api', key: 'test-key' }))
  assert.equal(usage.windows[0].name, '5 hours')
})
```

Use a local `node:http` server and point your endpoints at it, or stub `globalThis.fetch`
to rewrite requests to a local server (the proof plugin does this in
`plugins/vercel-token-pass-auth/test/index.test.mjs`). Never call the real provider in tests
and never put real keys in the repo.

The kit's own tests (`packages/opencode-auth-kit/test/`) show the full device-code flow
against a local OAuth mock server: pending, slow_down, expiry, refusal, refresh, 401 retry and
two-agent refresh locking.

## 4. Try it in magpie and OpenCode (3 min)

Use a sandbox HOME so your real magpie/OpenCode config is never touched:

```sh
sb=$(mktemp -d)
m() { env HOME=$sb XDG_CONFIG_HOME=$sb/.config XDG_CACHE_HOME=$sb/.cache magpie "$@"; }
m plugin add ./acme-auth </dev/null
m plugin --json                  # hooks load, methods listed, no load errors
m plugin login acme              # key field or device code
m provider test acme             # one tiny request
m quota                          # your usage hook
```

To see it in OpenCode 1.x, add the plugin package (or its folder) to `plugins` in
`opencode.json(c)`, restart, then `/connect` → pick your provider → `/models`.

## 5. Publish and list (2 min)

1. Add `repository` and `homepage` to `package.json` pointing at your GitHub repo.
2. `npm publish` (from the plugin folder; scoped names need `--access public`).
   Nothing in this kit publishes for you.
3. Tag the GitHub repo with the **`magpie-plugin`** topic: magpie lists it within minutes
   under "Unofficial, on GitHub". `magpie-community/plugins` no longer takes outside plugins
   or registry PRs (issue #2727) — the topic is the listing mechanism.
4. Folder plugin inside a larger repo? Add a `magpie-plugin.json` at the repo root with
   `{"path": "plugins/acme-auth"}` and publish to npm with `repository` naming that repo.
5. Keep `magpie`, `magpie-plugin`, `opencode`, `opencode-plugin`, `auth`/`provider` in
   `keywords`.

## Checklist

- [ ] Only official/public endpoints; no paywall or ToS bypass
- [ ] No secrets, tokens or auth headers printed or committed
- [ ] Sign-in, model list, config hook and quota (or no quota) covered by offline tests
- [ ] `npm run typecheck && npm test && npm run build` green
- [ ] README says what it signs in to, how, where the sign-in is kept, and which models it has
- [ ] `npm publish` + `magpie-plugin` topic when you're ready (never run by the kit)
