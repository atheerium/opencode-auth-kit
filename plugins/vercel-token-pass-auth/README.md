# Vercel Token Pass for OpenCode and magpie

Part of the [Atheerium](https://atheerium.com) toolkit.

OpenCode / magpie provider-auth plugin for **Vercel Token Pass** and **Token Pass Plus**,
Vercel's monthly coding plans on AI Gateway ($5 and $20 per month). Provider id:
`vercel-token-pass`.

Built with [`opencode-auth-kit`](../../packages/opencode-auth-kit). Unofficial; not affiliated
with Vercel.

## What it does

- **Signs in** with a Vercel AI Gateway API key (`vck_…`), created at
  <https://vercel.com/docs/ai-gateway/authentication-and-byok/api-keys>. A "Restrict to Token
  Pass only" key is recommended so requests fail with the vendor's 403/429 instead of falling
  back to your AI Gateway credits. No browser automation, no cookies, no scraping.
- **Stores the sign-in** in the host: magpie keeps it in `~/.config/magpie/plugin-auth.json`
  (OpenCode: `auth.json`). The plugin keeps no token file.
- **Lists the 9 featured Token Pass models** (from Vercel's docs, updated 2026-12-17):
  Kimi K3, Kimi K3.1 Pro, GLM 5.3, GLM 5.3 Flash, GLM 5.4, DeepSeek V4.1 Flash, DeepSeek V4.1
  Flash 1017, DeepSeek V4.1 Flash 1214, and Amazon Ergo 1.0. Context/output limits, reasoning,
  tool calling and input modalities come from the public catalog (`GET /v1/models`) and fall
  back to the documented defaults when the catalog is unreachable.
- **Reads quota** from `GET /v1/credits` (documented AI Gateway REST API):
  - the 5-hour window (`used / limit`, percent, reset time) on Token Pass ($5);
  - the monthly allowance (`granted / remaining`, percent, reset time) — or a `$remaining`
    display when the response omits `granted`;
  - the plan tier (Token Pass / Token Pass Plus) when the allowance amount tells;
  - when the key's team has no active Token Pass, the AI Gateway credit balance is shown
    instead.
- **Requests** go to `https://ai-gateway.vercel.sh/v1` through the OpenAI Responses API
  (`@ai-sdk/openai`, path `/responses`), which Token Pass documents for all featured models.
  Your key is sent as `Authorization: Bearer <key>` by the host.

Quota comes from magpie's `auth.usage` hook, so it shows in magpie's account card,
`magpie quota`, and `GET /v1/magpie/quotas`. OpenCode 1.x ignores that hook; the models and
requests work in both.

## Install

From a checkout of this repo:

```sh
magpie plugin add ./plugins/vercel-token-pass-auth
magpie plugin login vercel-token-pass      # paste the API key (or set AI_GATEWAY_API_KEY)
magpie provider test vercel-token-pass
magpie quota
```

From npm (after you publish it, see below):

```sh
magpie plugin add vercel-token-pass-auth
```

For OpenCode 1.x, add the built package or folder to `plugins` in `opencode.json(c)`:

```jsonc
{
  "plugins": ["./plugins/vercel-token-pass-auth"],
}
```

Then `/connect` → **Vercel Token Pass** → paste the key, and `/models` → pick
`vercel-token-pass/moonshotai/kimi-k3` and friends.

Environment fallback: `AI_GATEWAY_API_KEY`, then `VERCEL_TOKEN_PASS_API_KEY`.

## Not in scope

- No support for non-featured AI Gateway models or the `-fast` variants (they bill outside
  Token Pass).
- No strict `providerOptions.gateway.only = ["token-pass"]` injection; use a Token Pass-scoped
  key if you want to guarantee no fallback to AI Gateway credits.
- No OpenCode 2.x `Plugin.define` bridge in v0.1 (OpenCode 1.x and magpie use the v1 plugin
  shape this plugin exports).

## Develop

```sh
npm run typecheck
npm test        # builds, then runs offline tests against a local mock gateway
npm run build
```

Tests intercept `https://ai-gateway.vercel.sh/v1` and serve documented fixtures from a local
`node:http` server, so no real network or credential is used. The plugin has not been run
against a live Token Pass key in this repo (no credentials were available); verify with
`magpie provider test` and `magpie quota` once you add your key.

## Publish and list

1. Add `repository` and `homepage` to `package.json` pointing at your GitHub repo.
2. `npm publish` from this folder (you publish; nothing here does).
3. Give the repository the **`magpie-plugin`** topic on GitHub so magpie's Plugins page lists
   it under "Unofficial, on GitHub". Do not open a PR against
   `magpie-community/plugins/registry.json`: that repo lists only its own packages since
   2026-12-18 (#2727). For a plugin in a folder of a larger repo, add a `magpie-plugin.json`
   at the repo root with `{"path": "plugins/vercel-token-pass-auth"}` and make sure the
   published package's `repository` names the repo.

## Sources

- Token Pass: <https://vercel.com/docs/ai-gateway/token-pass> (updated 2026-12-17)
- AI Gateway REST API (`/v1/models`, `/v1/credits`):
  <https://vercel.com/docs/ai-gateway/sdks-and-apis/rest-api>
- Community request: magpie-community/plugins#2753
