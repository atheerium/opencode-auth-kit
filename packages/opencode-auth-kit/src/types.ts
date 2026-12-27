/**
 * Shared types for opencode-auth-kit.
 *
 * The shapes here mirror the OpenCode 1.x / magpie provider plugin API (v1 plugin-function
 * shape). The host owns the token store: plugins only read `getAuth()` and save through
 * `client.auth.set(...)`.
 */

export type AuthRecord = {
  type?: 'api' | 'oauth'
  key?: string
  access?: string
  refresh?: string
  expires?: number
  accountId?: string
  [key: string]: unknown
}

export type ClientLike = {
  auth?: {
    set?: (input: { path: { id: string }; body: unknown }) => Promise<unknown> | unknown
    lock?: <T>(
      input: { path: { id: string } },
      fn: (stored: AuthRecord | undefined) => Promise<T> | T,
    ) => Promise<unknown>
  }
}

export type PluginInput = {
  client?: ClientLike
  directory?: string
  [key: string]: unknown
}

export type GetAuth = () => Promise<AuthRecord | undefined> | AuthRecord | undefined

export type ApiKeyAuthSpec = {
  type: 'api-key'
  /** Environment variables checked, in order, when no key is saved by the host. */
  env?: string[]
  /** Where the user creates a key. Exposed as `auth.keysUrl`. */
  loginUrl?: string
  /** Hint shown inside the key field. */
  placeholder?: string
  /** Label for the key field. Defaults to "<label> API key". */
  label?: string
}

export type DeviceCodeAuthSpec = {
  type: 'device-code'
  clientId: string
  deviceEndpoint: string
  tokenEndpoint: string
  scope?: string
  clientSecret?: string
  audience?: string
  /** Extra fields sent with both the device and token requests. */
  extraParams?: Record<string, string>
  /** Minimum poll interval in ms; the server's `interval` wins when larger. */
  pollIntervalMs?: number
  /** Give up polling after this many ms. Defaults to the server's `expires_in` or 15 min. */
  timeoutMs?: number
  /** Label for the sign-in method. */
  label?: string
  /** Refresh this sign-in ahead of expiry. Defaults to true. */
  refresh?: boolean
  /** How long before `expires` to refresh, in ms. Defaults to 60 s. */
  refreshLeadMs?: number
}

export type AuthSpec = ApiKeyAuthSpec | DeviceCodeAuthSpec

export type ModelSpec = {
  id: string
  /** Model id sent to the API when it differs from `id`. */
  apiId?: string
  name?: string
  /** Context window in tokens. */
  context?: number
  /** Max output tokens. */
  output?: number
  reasoning?: boolean
  toolCall?: boolean
  /** Input modalities. Defaults to ["text"]. */
  input?: string[]
  cost?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number }
  variants?: Record<string, Record<string, unknown>>
  headers?: Record<string, string>
  disabled?: boolean
}

export type ModelsSpec = {
  /** Static models shown before sign-in and when no live list is available. */
  list?: ModelSpec[]
  /** Live per-account model list. Throw/return undefined to fall back to `list`. */
  fetch?: (
    token: string,
    ctx: ProviderContext,
  ) => Promise<ModelSpec[] | undefined> | ModelSpec[] | undefined
}

export type QuotaWindow = {
  /** Window label: "5h", "day", "week", "month" or any text. */
  label: string
  /** Percent used (0-100, above 100 when overspent). */
  usedPct?: number
  /** ISO 8601 string, epoch seconds or epoch milliseconds. */
  resetAt?: string | number
  /** Shown instead of the meter when there is no percentage. */
  display?: string
  /** Window length in seconds; inferred for 5h/day/week when omitted. */
  spanSeconds?: number
  amount?: number
  limit?: number
  unit?: string
  /** Prepaid wallet balance, in `unit`. */
  balance?: number
  balanceText?: string
}

export type QuotaCredits = {
  remaining: number
  unit?: string
  /** Words shown for the balance, e.g. "$12.40 Token Pass credit left". */
  text?: string
  resetAt?: string | number
}

export type QuotaResult = {
  windows: QuotaWindow[]
  credits?: QuotaCredits | number
  plan?: string
  user?: string
  balance?: string
  error?: string
}

export type QuotaSpec = {
  /** Declared window labels, e.g. ["5h", "week"]. Informational and validated for shape. */
  windows: string[]
  /**
   * Reads the account's quota. Return undefined when the plan has no quota API or has no
   * active plan. Throw on transport/auth failures; the kit turns that into `{ error }`.
   */
  fetch: (
    token: string,
    ctx: ProviderContext,
  ) => Promise<QuotaResult | undefined> | QuotaResult | undefined
}

export type ProviderContext = {
  providerId: string
  auth: AuthRecord | undefined
  fetch: typeof globalThis.fetch
}

export type ProviderAuthSpec = {
  /** Provider id used by OpenCode/magpie: `<id>/<model>` in configs. */
  id: string
  label: string
  auth: AuthSpec
  /** Base URL of the OpenAI-compatible (or other) API. */
  baseUrl: string
  /** AI SDK package for the API. Defaults to "@ai-sdk/openai-compatible". */
  npm?: string
  /** Static headers sent with every request. */
  headers?: Record<string, string>
  /** Default models before sign-in; also the fallback list. */
  models?: ModelSpec[] | ModelsSpec
  /** Quota reader. Omit when the plan publishes no quota API. */
  quota?: QuotaSpec
  /** Lock directory for refresh locks. Defaults to `<tmpdir>/opencode-auth-kit`. */
  lockDir?: string
}

/** Normalised model in the config-hook shape used by OpenCode 1.x / magpie. */
export type ConfigModel = {
  name: string
  id?: string
  limit?: { context?: number; output?: number }
  reasoning?: boolean
  tool_call?: boolean
  modalities?: { input: string[] }
  cost?: { input?: number; output?: number; cache_read?: number; cache_write?: number }
  variants?: Record<string, Record<string, unknown>>
  headers?: Record<string, string>
  disabled?: boolean
}

export type NormalizedSpec = {
  id: string
  label: string
  auth: AuthSpec
  baseUrl: string
  npm: string
  headers?: Record<string, string>
  models: ModelSpec[]
  modelsFetch?: ModelsSpec['fetch']
  quota?: QuotaSpec
  lockDir?: string
}
