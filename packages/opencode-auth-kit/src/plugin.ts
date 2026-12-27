import type {
  AuthRecord,
  ClientLike,
  GetAuth,
  NormalizedSpec,
  PluginInput,
  ProviderAuthSpec,
  ProviderContext,
} from './types.js'
import { methodLabels, normalizeModel, normalizeQuotaResult, normalizeSpec, resolveToken, toConfigModel } from './normalize.js'
import { defaultLockDir } from './lock.js'
import { exchangeRefresh, makeDeviceMethod, needsRefresh, refreshUnderLock, withLockRefresh } from './device.js'

export type PluginHooks = {
  config: (cfg: Record<string, unknown>) => Promise<void>
  auth: Record<string, unknown>
  provider?: Record<string, unknown>
}

export type ProviderAuthPlugin = ((input?: PluginInput) => Promise<PluginHooks>) & {
  providerId: string
  spec: NormalizedSpec
}

function fnFetch(): typeof globalThis.fetch {
  return (...args: Parameters<typeof fetch>) => globalThis.fetch(...args)
}

function providerContext(spec: NormalizedSpec, auth: AuthRecord | undefined): ProviderContext {
  return { providerId: spec.id, auth, fetch: fnFetch() }
}

function buildConfigHook(spec: NormalizedSpec) {
  return async (cfg: Record<string, unknown>): Promise<void> => {
    const providers = ((cfg.provider ??= {}) as Record<string, unknown>)
    if (providers[spec.id]) return
    const models: Record<string, unknown> = {}
    for (const model of spec.models) models[model.id] = toConfigModel(model)
    providers[spec.id] = {
      name: spec.label,
      npm: spec.npm,
      api: spec.baseUrl,
      ...(spec.auth.type === 'api-key' && spec.auth.env?.length ? { env: [...spec.auth.env] } : {}),
      ...(spec.headers ? { headers: { ...spec.headers } } : {}),
      models,
    }
  }
}

function buildApiKeyLoader(spec: NormalizedSpec) {
  return async (getAuth: GetAuth) => {
    const auth = await getAuth()
    const key = resolveToken(auth, spec)
    if (!key) return {}
    return {
      baseURL: spec.baseUrl,
      apiKey: key,
      ...(spec.headers ? { headers: { ...spec.headers } } : {}),
    }
  }
}

function buildDeviceLoader(spec: NormalizedSpec, client: ClientLike | undefined, lockDir: string) {
  const deviceAuth = spec.auth.type === 'device-code' ? spec.auth : undefined
  const leadMs = deviceAuth?.refreshLeadMs ?? 60_000

  const renew = async (getAuth: GetAuth, options: { force?: boolean } = {}) => {
    if (!deviceAuth) return getAuth()
    return refreshUnderLock(
      { specId: spec.id, auth: deviceAuth, lockDir, client, getAuth, leadMs },
      { force: options.force },
    )
  }

  return async (getAuth: GetAuth) => {
    const initial = await getAuth()
    if (initial?.type !== 'oauth' && !initial?.access) return {}
    return {
      baseURL: spec.baseUrl,
      apiKey: initial.access ?? '',
      ...(spec.headers ? { headers: { ...spec.headers } } : {}),
      async fetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
        let auth = await renew(getAuth)
        if (!auth?.access) throw new Error(`${spec.label} is not signed in; sign in again`)
        const firstAccess = auth.access

        const send = (token: string) => {
          const headers = new Headers(init?.headers)
          if (spec.headers) for (const [k, v] of Object.entries(spec.headers)) headers.set(k, v)
          headers.set('authorization', `Bearer ${token}`)
          return globalThis.fetch(input, { ...init, headers })
        }

        let res = await send(firstAccess)
        if (res.status === 401 && auth.refresh) {
          let renewed: AuthRecord | undefined
          try {
            renewed = await renew(getAuth, { force: true })
          } catch {
            return res
          }
          if (renewed?.access && renewed.access !== auth.access) {
            const nextToken = renewed.access
            auth = renewed
            res = await send(nextToken)
          }
        }
        return res
      },
    }
  }
}

function buildModelsHook(spec: NormalizedSpec, client: ClientLike | undefined, lockDir: string) {
  if (!spec.modelsFetch) return undefined
  const listFetch = spec.modelsFetch
  const deviceAuth = spec.auth.type === 'device-code' ? spec.auth : undefined
  const leadMs = deviceAuth?.refreshLeadMs ?? 60_000

  return async (provider: Record<string, unknown> | undefined, options?: { auth?: AuthRecord }) => {
    const base = (provider?.models ?? {}) as Record<string, Record<string, unknown>>
    if (!options?.auth) return base
    let auth = options.auth
    if (deviceAuth && needsRefresh(auth, leadMs)) {
      try {
        auth =
          (await refreshUnderLock(
            { specId: spec.id, auth: deviceAuth, lockDir, client, getAuth: () => auth, leadMs },
            {},
          )) ?? auth
      } catch {
        // Use the token we have; the list call will fail and we fall back.
      }
    }
    const token = resolveToken(auth, spec)
    if (!token) return base
    let raw: unknown
    try {
      raw = await listFetch(token, providerContext(spec, auth))
    } catch {
      return base
    }
    if (!Array.isArray(raw) || raw.length === 0) return base
    const firstKey = Object.keys(base)[0]
    const first = firstKey ? base[firstKey] : undefined
    const out: Record<string, unknown> = {}
    raw.forEach((item, index) => {
      let model
      try {
        model = normalizeModel(item, index)
      } catch {
        return
      }
      const prev = base[model.id] ?? first ?? {}
      const cfg = toConfigModel(model)
      out[model.id] = {
        ...prev,
        id: model.id,
        name: cfg.name,
        ...(cfg.limit ? { limit: { ...((prev.limit as Record<string, unknown> | undefined) ?? {}), ...cfg.limit } } : {}),
        ...(model.apiId
          ? { api: { ...((prev.api as Record<string, unknown> | undefined) ?? {}), id: model.apiId, url: spec.baseUrl, npm: spec.npm } }
          : {}),
      }
    })
    return Object.keys(out).length ? out : base
  }
}

function buildUsageHook(spec: NormalizedSpec, client: ClientLike | undefined, lockDir: string) {
  const quota = spec.quota
  if (!quota) return undefined
  const deviceAuth = spec.auth.type === 'device-code' ? spec.auth : undefined
  const leadMs = deviceAuth?.refreshLeadMs ?? 60_000

  return async (getAuth: GetAuth) => {
    let auth = await getAuth()
    if (deviceAuth && needsRefresh(auth, leadMs)) {
      try {
        auth = (await refreshUnderLock({ specId: spec.id, auth: deviceAuth, lockDir, client, getAuth, leadMs }, {})) ?? auth
      } catch {
        // Use the token we have; the quota read may still work or return a clear error.
      }
    }
    const token = resolveToken(auth, spec)
    if (!token) return { error: 'Not signed in', windows: [] }
    try {
      const result = await quota.fetch(token, providerContext(spec, auth))
      return normalizeQuotaResult(result) ?? { windows: [] }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { error: message, windows: [] }
    }
  }
}

function buildAuthHook(spec: NormalizedSpec, client: ClientLike | undefined, lockDir: string): Record<string, unknown> {
  const { keyLabel, deviceLabel } = methodLabels(spec)
  const auth: Record<string, unknown> = { provider: spec.id }

  if (spec.auth.type === 'api-key') {
    auth.methods = [
      {
        type: 'api',
        label: spec.auth.label ?? keyLabel,
        ...(spec.auth.placeholder ? { placeholder: spec.auth.placeholder } : {}),
      },
    ]
    if (spec.auth.loginUrl) auth.keysUrl = spec.auth.loginUrl
    auth.loader = buildApiKeyLoader(spec)
  } else {
    const deviceAuth = spec.auth
    auth.methods = [makeDeviceMethod(deviceAuth, deviceLabel)]
    auth.loader = buildDeviceLoader(spec, client, lockDir)
    if (deviceAuth.refresh !== false) {
      const leadMs = deviceAuth.refreshLeadMs ?? 60_000
      auth.refreshLead = leadMs
      auth.refresh = async (record: AuthRecord | undefined) => {
        if (!record || record.type !== 'oauth' || !record.refresh) return undefined
        const next = await withLockRefresh(lockDir, `${spec.id}.refresh`, () =>
          exchangeForHook(deviceAuth, record.refresh as string),
        )
        return next
      }
    }
  }

  const usage = buildUsageHook(spec, client, lockDir)
  if (usage) auth.usage = usage
  return auth
}

async function exchangeForHook(
  auth: Extract<NormalizedSpec['auth'], { type: 'device-code' }>,
  refreshToken: string,
): Promise<Record<string, unknown>> {
  const refreshed = await exchangeRefresh(auth, refreshToken)
  return {
    access: refreshed.access,
    refresh: refreshed.refresh,
    ...(refreshed.expires !== undefined ? { expires: refreshed.expires } : {}),
    ...(refreshed.accountId ? { accountId: refreshed.accountId } : {}),
  }
}

export function defineProviderAuth(input: ProviderAuthSpec): ProviderAuthPlugin {
  const spec = normalizeSpec(input)
  const lockDir = spec.lockDir ?? defaultLockDir()

  const plugin = (async (pluginInput: PluginInput = {}): Promise<PluginHooks> => {
    const client = pluginInput.client
    const hooks: PluginHooks = {
      config: buildConfigHook(spec),
      auth: buildAuthHook(spec, client, lockDir),
    }
    const models = buildModelsHook(spec, client, lockDir)
    if (models) hooks.provider = { id: spec.id, models }
    return hooks
  }) as ProviderAuthPlugin

  plugin.providerId = spec.id
  plugin.spec = spec
  return plugin
}
