import { defineProviderAuth, type ModelSpec } from 'opencode-auth-kit'

const BASE_URL = 'https://ai-gateway.vercel.sh/v1'

/**
 * Featured Token Pass models, from Vercel's docs (updated 2026-12-17):
 * https://vercel.com/docs/ai-gateway/token-pass#featured-models-and-providers
 * The live list in GET /v1/models overrides names and limits when it is available.
 */
const FEATURED: ModelSpec[] = [
  { id: 'moonshotai/kimi-k3', name: 'Kimi K3', context: 1_000_000, output: 131_072, reasoning: true, toolCall: true, input: ['text', 'image', 'pdf', 'video'] },
  { id: 'moonshotai/kimi-k3.1-pro', name: 'Kimi K3.1 Pro', context: 1_000_000, output: 262_144, reasoning: true, toolCall: true, input: ['text', 'image'] },
  { id: 'zai/glm-5.3', name: 'GLM 5.3', context: 1_000_000, output: 131_072, reasoning: true, toolCall: true, input: ['text'] },
  { id: 'zai/glm-5.3-flash', name: 'GLM 5.3 Flash', context: 1_000_000, output: 131_000, reasoning: true, toolCall: true, input: ['text', 'image', 'video'] },
  { id: 'zai/glm-5.4', name: 'GLM 5.4', context: 1_048_576, output: 262_144, reasoning: true, toolCall: true, input: ['text', 'image'] },
  { id: 'deepseek/deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', context: 1_048_576, output: 32_768, reasoning: true, toolCall: true, input: ['text', 'image', 'pdf'] },
  { id: 'deepseek/deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1017', context: 1_048_576, output: 262_144, reasoning: true, toolCall: true, input: ['text', 'image', 'pdf'] },
  { id: 'deepseek/deepseek-v4.1-flash-1214', name: 'DeepSeek V4.1 Flash 1214', context: 1_048_576, output: 262_144, reasoning: true, toolCall: true, input: ['text', 'image', 'pdf'] },
  { id: 'amazon/ergo-1.0', name: 'Ergo 1.0', context: 1_048_576, output: 131_072, reasoning: true, toolCall: true, input: ['text'] },
]

const FEATURED_IDS = new Set(FEATURED.map((m) => m.id))

type CatalogModel = {
  id?: unknown
  name?: unknown
  context_window?: unknown
  max_tokens?: unknown
  tags?: unknown
  modalities?: { input?: unknown }
}

function money(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

function usd(value: number): string {
  return `$${value.toFixed(2)}`
}

function asTime(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined
}

export default defineProviderAuth({
  id: 'vercel-token-pass',
  label: 'Vercel Token Pass',
  auth: {
    type: 'api-key',
    env: ['AI_GATEWAY_API_KEY', 'VERCEL_TOKEN_PASS_API_KEY'],
    loginUrl: 'https://vercel.com/docs/ai-gateway/authentication-and-byok/api-keys',
    placeholder: 'vck_…',
    label: 'Vercel AI Gateway API key (Token Pass)',
  },
  baseUrl: BASE_URL,
  // Vercel's OpenResponses endpoint (/v1/responses); Token Pass documents all featured models on it.
  npm: '@ai-sdk/openai',

  models: {
    list: FEATURED,
    async fetch(token, { fetch }) {
      const res = await fetch(`${BASE_URL}/models`, {
        headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      })
      if (!res.ok) return undefined
      const body = (await res.json()) as { data?: unknown }
      const rows = Array.isArray(body.data) ? (body.data as CatalogModel[]) : []
      const catalog = new Map<string, CatalogModel>()
      for (const row of rows) {
        if (typeof row?.id === 'string' && FEATURED_IDS.has(row.id)) catalog.set(row.id, row)
      }
      return FEATURED.map((base) => {
        const live = catalog.get(base.id)
        if (!live) return base
        const tags = Array.isArray(live.tags) ? live.tags.filter((t): t is string => typeof t === 'string') : []
        const modalities = Array.isArray(live.modalities?.input)
          ? live.modalities.input.filter((m): m is string => typeof m === 'string')
          : undefined
        const context = typeof live.context_window === 'number' && live.context_window > 0 ? live.context_window : base.context
        const output = typeof live.max_tokens === 'number' && live.max_tokens > 0 ? live.max_tokens : base.output
        return {
          ...base,
          name: typeof live.name === 'string' && live.name ? live.name : base.name,
          ...(context !== undefined ? { context } : {}),
          ...(output !== undefined ? { output } : {}),
          ...(tags.length ? { reasoning: tags.includes('reasoning'), toolCall: tags.includes('tool-use') } : {}),
          ...(modalities?.length ? { input: modalities } : {}),
        }
      })
    },
  },

  quota: {
    windows: ['5h', 'month'],
    async fetch(token, { fetch }) {
      const res = await fetch(`${BASE_URL}/credits`, {
        headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      })
      if (res.status === 401) throw new Error('Vercel AI Gateway rejected the API key (HTTP 401)')
      if (!res.ok) throw new Error(`Vercel AI Gateway answered HTTP ${res.status}`)
      const body = (await res.json()) as {
        balance?: unknown
        total_used?: unknown
        token_pass?: null | {
          granted?: unknown
          remaining?: unknown
          resets_at?: unknown
          window?: null | { limit?: unknown; used?: unknown; started_at?: unknown; resets_at?: unknown }
        }
      }
      const gatewayBalance = money(body.balance)
      const pass = body.token_pass
      if (!pass) {
        return {
          windows: [],
          ...(gatewayBalance !== undefined
            ? { credits: { remaining: gatewayBalance, unit: 'USD', text: `${usd(gatewayBalance)} AI Gateway credits (no active Token Pass)` } }
            : {}),
        }
      }

      const granted = money(pass.granted)
      const remaining = money(pass.remaining)
      const monthlyReset = asTime(pass.resets_at)
      const windows = []

      // 5-hour fixed window (Token Pass $5 plan; the Plus plan returns window: null).
      const win = pass.window
      if (win) {
        const limit = money(win.limit)
        const used = money(win.used)
        if (limit !== undefined && limit > 0 && used !== undefined) {
          const resetAt = asTime(win.resets_at)
          windows.push({
            label: '5h',
            usedPct: (used / limit) * 100,
            ...(resetAt ? { resetAt } : {}),
            display: `${usd(used)} of ${usd(limit)} used this 5-hour window`,
          })
        }
      }

      // Monthly allowance (the Token Pass credit resets at the end of the billing period).
      if (granted !== undefined && granted > 0 && remaining !== undefined) {
        windows.push({
          label: 'month',
          usedPct: ((granted - remaining) / granted) * 100,
          ...(monthlyReset ? { resetAt: monthlyReset } : {}),
          display: `${usd(remaining)} of ${usd(granted)} left`,
        })
      } else if (remaining !== undefined) {
        windows.push({
          label: 'month',
          ...(monthlyReset ? { resetAt: monthlyReset } : {}),
          display: `${usd(remaining)} Token Pass credit left`,
        })
      }

      const plan =
        granted !== undefined && granted > 0
          ? granted >= 20
            ? 'Token Pass Plus'
            : 'Token Pass'
          : remaining !== undefined && pass.window === null
            ? 'Token Pass Plus'
            : undefined

      return {
        windows,
        ...(plan ? { plan } : {}),
        ...(granted !== undefined && remaining !== undefined
          ? {}
          : gatewayBalance !== undefined
            ? { credits: { remaining: gatewayBalance, unit: 'USD', text: `${usd(gatewayBalance)} AI Gateway credits` } }
            : {}),
      }
    },
  },
})
