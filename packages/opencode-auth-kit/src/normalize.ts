import type {
  AuthRecord,
  AuthSpec,
  ConfigModel,
  ModelSpec,
  ModelsSpec,
  NormalizedSpec,
  ProviderAuthSpec,
  QuotaResult,
  QuotaSpec,
  QuotaWindow,
} from './types.js'

const ID_RE = /^[a-z0-9][a-z0-9._-]*$/
const WINDOW_SPANS: Record<string, number> = {
  '5h': 5 * 60 * 60,
  '5 hours': 5 * 60 * 60,
  day: 24 * 60 * 60,
  '24h': 24 * 60 * 60,
  week: 7 * 24 * 60 * 60,
  '7d': 7 * 24 * 60 * 60,
  month: 30 * 24 * 60 * 60,
}

export function windowSpanSeconds(label: string): number | undefined {
  return WINDOW_SPANS[label.trim().toLowerCase()]
}

function windowName(label: string): string {
  switch (label.trim().toLowerCase()) {
    case '5h':
      return '5 hours'
    case '7d':
      return 'week'
    case '24h':
      return 'day'
    default:
      return label
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assertString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`opencode-auth-kit: "${field}" must be a non-empty string`)
  return value
}

function assertUrl(value: unknown, field: string): string {
  const text = assertString(value, field)
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new Error(`opencode-auth-kit: "${field}" must be a valid URL`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`opencode-auth-kit: "${field}" must be an http(s) URL`)
  }
  return text
}

function normalizeAuthSpec(auth: unknown): AuthSpec {
  if (!isRecord(auth)) throw new Error('opencode-auth-kit: "auth" is required')
  const type = auth.type
  if (type === 'api-key') {
    if (auth.env !== undefined) {
      if (!Array.isArray(auth.env) || auth.env.some((v) => typeof v !== 'string' || !v.trim())) {
        throw new Error('opencode-auth-kit: "auth.env" must be an array of environment variable names')
      }
    }
    if (auth.loginUrl !== undefined) assertUrl(auth.loginUrl, 'auth.loginUrl')
    return {
      type: 'api-key',
      ...(auth.env ? { env: [...(auth.env as string[])] } : {}),
      ...(auth.loginUrl ? { loginUrl: auth.loginUrl as string } : {}),
      ...(typeof auth.placeholder === 'string' ? { placeholder: auth.placeholder } : {}),
      ...(typeof auth.label === 'string' ? { label: auth.label } : {}),
    }
  }
  if (type === 'device-code') {
    const poll = auth.pollIntervalMs
    if (poll !== undefined && (typeof poll !== 'number' || !Number.isFinite(poll) || poll <= 0)) {
      throw new Error('opencode-auth-kit: "auth.pollIntervalMs" must be a positive number')
    }
    const timeout = auth.timeoutMs
    if (timeout !== undefined && (typeof timeout !== 'number' || !Number.isFinite(timeout) || timeout <= 0)) {
      throw new Error('opencode-auth-kit: "auth.timeoutMs" must be a positive number')
    }
    const lead = auth.refreshLeadMs
    if (lead !== undefined && (typeof lead !== 'number' || !Number.isFinite(lead) || lead < 0)) {
      throw new Error('opencode-auth-kit: "auth.refreshLeadMs" must be a non-negative number')
    }
    if (auth.extraParams !== undefined) {
      if (!isRecord(auth.extraParams) || Object.values(auth.extraParams).some((v) => typeof v !== 'string')) {
        throw new Error('opencode-auth-kit: "auth.extraParams" must be a record of strings')
      }
    }
    return {
      type: 'device-code',
      clientId: assertString(auth.clientId, 'auth.clientId'),
      deviceEndpoint: assertUrl(auth.deviceEndpoint, 'auth.deviceEndpoint'),
      tokenEndpoint: assertUrl(auth.tokenEndpoint, 'auth.tokenEndpoint'),
      ...(typeof auth.scope === 'string' ? { scope: auth.scope } : {}),
      ...(typeof auth.clientSecret === 'string' ? { clientSecret: auth.clientSecret } : {}),
      ...(typeof auth.audience === 'string' ? { audience: auth.audience } : {}),
      ...(auth.extraParams ? { extraParams: { ...(auth.extraParams as Record<string, string>) } } : {}),
      ...(poll !== undefined ? { pollIntervalMs: poll } : {}),
      ...(timeout !== undefined ? { timeoutMs: timeout } : {}),
      ...(typeof auth.label === 'string' ? { label: auth.label } : {}),
      ...(typeof auth.refresh === 'boolean' ? { refresh: auth.refresh } : {}),
      ...(lead !== undefined ? { refreshLeadMs: lead } : {}),
    }
  }
  throw new Error('opencode-auth-kit: "auth.type" must be "api-key" or "device-code"')
}

export function normalizeModel(model: unknown, index = 0): ModelSpec {
  if (!isRecord(model)) throw new Error(`opencode-auth-kit: models[${index}] must be an object`)
  const id = assertString(model.id, `models[${index}].id`)
  const out: ModelSpec = { id }
  if (typeof model.apiId === 'string' && model.apiId) out.apiId = model.apiId
  if (typeof model.name === 'string' && model.name) out.name = model.name
  if (model.context !== undefined) {
    if (typeof model.context !== 'number' || !Number.isFinite(model.context) || model.context < 0) {
      throw new Error(`opencode-auth-kit: models[${index}].context must be a non-negative number`)
    }
    out.context = model.context
  }
  if (model.output !== undefined) {
    if (typeof model.output !== 'number' || !Number.isFinite(model.output) || model.output < 0) {
      throw new Error(`opencode-auth-kit: models[${index}].output must be a non-negative number`)
    }
    out.output = model.output
  }
  if (typeof model.reasoning === 'boolean') out.reasoning = model.reasoning
  if (typeof model.toolCall === 'boolean') out.toolCall = model.toolCall
  if (model.input !== undefined) {
    if (!Array.isArray(model.input) || model.input.some((v) => typeof v !== 'string')) {
      throw new Error(`opencode-auth-kit: models[${index}].input must be an array of modality names`)
    }
    out.input = [...(model.input as string[])]
  }
  if (isRecord(model.cost)) {
    const cost: NonNullable<ModelSpec['cost']> = {}
    for (const key of ['input', 'output', 'cacheRead', 'cacheWrite'] as const) {
      const v = model.cost[key]
      if (v !== undefined) {
        if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`opencode-auth-kit: models[${index}].cost.${key} must be a number`)
        cost[key] = v
      }
    }
    out.cost = cost
  }
  if (isRecord(model.variants)) out.variants = model.variants as Record<string, Record<string, unknown>>
  if (isRecord(model.headers)) {
    const headers = Object.fromEntries(Object.entries(model.headers).filter(([, v]) => typeof v === 'string')) as Record<string, string>
    out.headers = headers
  }
  if (typeof model.disabled === 'boolean') out.disabled = model.disabled
  return out
}

export function toConfigModel(model: ModelSpec): ConfigModel {
  const out: ConfigModel = { name: model.name ?? model.id }
  if (model.apiId) out.id = model.apiId
  if (model.context !== undefined || model.output !== undefined) {
    out.limit = {
      ...(model.context !== undefined ? { context: model.context } : {}),
      ...(model.output !== undefined ? { output: model.output } : {}),
    }
  }
  if (model.reasoning !== undefined) out.reasoning = model.reasoning
  if (model.toolCall !== undefined) out.tool_call = model.toolCall
  if (model.input !== undefined) out.modalities = { input: [...model.input] }
  if (model.cost) {
    out.cost = {
      ...(model.cost.input !== undefined ? { input: model.cost.input } : {}),
      ...(model.cost.output !== undefined ? { output: model.cost.output } : {}),
      ...(model.cost.cacheRead !== undefined ? { cache_read: model.cost.cacheRead } : {}),
      ...(model.cost.cacheWrite !== undefined ? { cache_write: model.cost.cacheWrite } : {}),
    }
  }
  if (model.variants) out.variants = model.variants
  if (model.headers) out.headers = model.headers
  if (model.disabled !== undefined) out.disabled = model.disabled
  return out
}

function normalizeModels(models: unknown): { list: ModelSpec[]; fetch?: ModelsSpec['fetch'] } {
  if (models === undefined) return { list: [] }
  if (Array.isArray(models)) return { list: models.map((m, i) => normalizeModel(m, i)) }
  if (isRecord(models)) {
    const list = Array.isArray(models.list) ? models.list.map((m, i) => normalizeModel(m, i)) : []
    if (models.fetch !== undefined && typeof models.fetch !== 'function') {
      throw new Error('opencode-auth-kit: "models.fetch" must be a function')
    }
    return { list, ...(typeof models.fetch === 'function' ? { fetch: models.fetch as ModelsSpec['fetch'] } : {}) }
  }
  throw new Error('opencode-auth-kit: "models" must be an array or { list, fetch }')
}

function normalizeQuota(quota: unknown): QuotaSpec | undefined {
  if (quota === undefined) return undefined
  if (!isRecord(quota)) throw new Error('opencode-auth-kit: "quota" must be an object')
  if (!Array.isArray(quota.windows) || quota.windows.some((w) => typeof w !== 'string' || !w.trim())) {
    throw new Error('opencode-auth-kit: "quota.windows" must be an array of window labels')
  }
  if (typeof quota.fetch !== 'function') throw new Error('opencode-auth-kit: "quota.fetch" must be a function')
  return {
    windows: [...(quota.windows as string[])],
    fetch: quota.fetch as QuotaSpec['fetch'],
  }
}

export function normalizeSpec(spec: ProviderAuthSpec): NormalizedSpec {
  if (!isRecord(spec)) throw new Error('opencode-auth-kit: defineProviderAuth expects an object')
  const id = assertString(spec.id, 'id')
  if (!ID_RE.test(id)) {
    throw new Error('opencode-auth-kit: "id" must be lowercase letters, digits, ".", "_" or "-"')
  }
  const label = assertString(spec.label, 'label')
  const auth = normalizeAuthSpec(spec.auth)
  const baseUrl = assertUrl(spec.baseUrl, 'baseUrl')
  if (spec.npm !== undefined) assertString(spec.npm, 'npm')
  if (spec.headers !== undefined) {
    if (!isRecord(spec.headers) || Object.values(spec.headers).some((v) => typeof v !== 'string')) {
      throw new Error('opencode-auth-kit: "headers" must be a record of strings')
    }
  }
  if (spec.lockDir !== undefined) assertString(spec.lockDir, 'lockDir')
  const { list, fetch } = normalizeModels(spec.models)
  const seen = new Set<string>()
  for (const m of list) {
    if (seen.has(m.id)) throw new Error(`opencode-auth-kit: duplicate model id "${m.id}"`)
    seen.add(m.id)
  }
  const quota = normalizeQuota(spec.quota)
  return {
    id,
    label,
    auth,
    baseUrl,
    npm: spec.npm ?? '@ai-sdk/openai-compatible',
    ...(spec.headers ? { headers: { ...spec.headers } } : {}),
    models: list,
    ...(fetch ? { modelsFetch: fetch } : {}),
    ...(quota ? { quota } : {}),
    ...(spec.lockDir ? { lockDir: spec.lockDir } : {}),
  }
}

export function normalizeQuotaResult(result: QuotaResult | undefined): Record<string, unknown> | undefined {
  if (result === undefined) return undefined
  if (!isRecord(result)) return { windows: [], error: 'quota reader returned a non-object' }
  const out: Record<string, unknown> = {}
  const windows: Record<string, unknown>[] = []
  for (const w of Array.isArray(result.windows) ? result.windows : []) {
    windows.push(normalizeQuotaWindow(w))
  }
  if (result.credits !== undefined) {
    const credits = result.credits
    if (typeof credits === 'number') {
      windows.push({ name: 'Credits', balance: credits, balanceText: String(credits) })
    } else if (isRecord(credits)) {
      const cw: Record<string, unknown> = { name: 'Credits' }
      if (typeof credits.remaining === 'number') cw.balance = credits.remaining
      if (credits.unit) cw.unit = credits.unit
      if (credits.text) cw.balanceText = credits.text
      if (credits.resetAt !== undefined) cw.resetsAt = credits.resetAt
      windows.push(cw)
    }
  }
  out.windows = windows
  for (const key of ['plan', 'user', 'balance', 'error'] as const) {
    if (typeof result[key] === 'string') out[key] = result[key]
  }
  return out
}

export function normalizeQuotaWindow(w: QuotaWindow): Record<string, unknown> {
  const out: Record<string, unknown> = { name: windowName(w.label) }
  if (typeof w.usedPct === 'number' && Number.isFinite(w.usedPct)) out.used = w.usedPct
  if (w.resetAt !== undefined) out.resetsAt = w.resetAt
  if (w.display !== undefined) out.display = w.display
  const span = w.spanSeconds ?? windowSpanSeconds(w.label)
  if (span !== undefined) out.span = span
  for (const key of ['amount', 'limit', 'balance'] as const) {
    if (typeof w[key] === 'number' && Number.isFinite(w[key])) out[key] = w[key]
  }
  if (w.unit !== undefined) out.unit = w.unit
  if (w.balanceText !== undefined) out.balanceText = w.balanceText
  return out
}

export function resolveToken(auth: AuthRecord | undefined, spec: NormalizedSpec): string | undefined {
  const direct = auth?.type === 'api' ? auth.key : auth?.type === 'oauth' ? auth.access : auth?.key ?? auth?.access
  if (typeof direct === 'string' && direct) return direct
  if (spec.auth.type === 'api-key') {
    for (const name of spec.auth.env ?? []) {
      const value = process.env[name]
      if (value) return value
    }
  }
  return undefined
}

export function methodLabels(spec: NormalizedSpec): { keyLabel: string; deviceLabel: string } {
  const keyLabel = spec.auth.type === 'api-key' && spec.auth.label ? spec.auth.label : `${spec.label} API key`
  const deviceLabel = spec.auth.type === 'device-code' && spec.auth.label ? spec.auth.label : `Sign in with ${spec.label} (device code)`
  return { keyLabel, deviceLabel }
}
