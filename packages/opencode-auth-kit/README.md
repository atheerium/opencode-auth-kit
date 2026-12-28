# opencode-auth-kit

Part of the [Atheerium](https://atheerium.com) toolkit.

Build OpenCode v1 / magpie provider-auth plugins in 20 minutes: API-key and OAuth device-code
flows, host-owned token storage with locked refresh, model lists and a quota helper.

```ts
import { defineProviderAuth } from 'opencode-auth-kit'

export default defineProviderAuth({
  id: 'acme',
  label: 'Acme Coding Plan',
  auth: { type: 'api-key', env: ['ACME_API_KEY'], loginUrl: 'https://acme.example/keys' },
  baseUrl: 'https://api.acme.example/v1',
  models: [{ id: 'acme-coder-1', context: 200000 }],
  quota: { windows: ['5h', 'week'], fetch: async (token) => ({ windows: [] }) },
})
```

Scaffold a plugin with `npx create-opencode-auth-plugin <id>` (`--device-code` for the OAuth
device grant). Full guide: `docs/HOWTO.md` in the repository. Zero runtime dependencies.
Requires Node >= 20.

## API

- `defineProviderAuth(spec)` returns the plugin function (`(input) => hooks`) with
  `providerId` and `spec` attached. Export it as `default` from your plugin entry.
- `spec`: `id`, `label`, `auth`, `baseUrl`, optional `npm`, `headers`, `models`, `quota`,
  `lockDir`.
- `auth`: `{ type: 'api-key', env?, loginUrl?, placeholder?, label? }` or
  `{ type: 'device-code', clientId, deviceEndpoint, tokenEndpoint, scope?, clientSecret?,
  audience?, extraParams?, pollIntervalMs?, timeoutMs?, refresh?, refreshLeadMs? }`.
- `models`: `ModelSpec[]` or `{ list, fetch }`.
- `quota`: `{ windows: string[], fetch(token, ctx) }`. `fetch` returns
  `{ windows: [{ label, usedPct, resetAt, display?, spanSeconds?, amount?, limit?, unit?,
  balance?, balanceText? }], credits?, plan?, user?, balance?, error? }` or `undefined`.
  Labels `5h`, `day`, `week`, `month` map to magpie windows with spans.
- Hooks returned: `config`, `auth` (`provider`, `methods`, `loader`, `refresh` + `refreshLead`
  for device-code, `usage` when `quota` is set), and `provider.models` when `models.fetch`
  is set.
- Token storage stays in the host (`~/.config/magpie/plugin-auth.json` / OpenCode `auth.json`);
  the kit only adds a lock file for refresh serialisation.
