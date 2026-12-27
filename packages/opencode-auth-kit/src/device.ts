import type { AuthRecord, DeviceCodeAuthSpec, GetAuth, ClientLike } from './types.js'
import { withLock, type LockOptions } from './lock.js'

const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'
const DEFAULT_POLL_MS = 5_000
const DEFAULT_TIMEOUT_MS = 15 * 60_000

export type Tokens = {
  access: string
  refresh?: string
  expires?: number
  accountId?: string
  [key: string]: unknown
}

export class OAuthError extends Error {
  code: string
  status?: number
  signIn?: 'expired'
  constructor(code: string, message: string, status?: number) {
    super(message)
    this.name = 'OAuthError'
    this.code = code
    this.status = status
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text().catch(() => '')
  if (!text) return {}
  try {
    const parsed = JSON.parse(text)
    return isRecord(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function describe(res: Response, body: Record<string, unknown>): string {
  const error = typeof body.error === 'string' ? body.error : undefined
  const desc = typeof body.error_description === 'string' ? body.error_description : undefined
  return [error, desc].filter(Boolean).join(': ') || `HTTP ${res.status}`
}

function form(fields: Record<string, string | undefined>): URLSearchParams {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== '') params.set(key, value)
  }
  return params
}

function accountIdOf(body: Record<string, unknown>): string | undefined {
  for (const key of ['account_id', 'accountId']) {
    if (typeof body[key] === 'string' && body[key]) return body[key] as string
  }
  if (typeof body.email === 'string' && body.email) return body.email
  return undefined
}

function tokensOf(body: Record<string, unknown>): Tokens | undefined {
  const access = typeof body.access_token === 'string' ? body.access_token : typeof body.access === 'string' ? body.access : undefined
  if (!access) return undefined
  const refresh = typeof body.refresh_token === 'string' ? body.refresh_token : typeof body.refresh === 'string' ? body.refresh : undefined
  const expiresIn = typeof body.expires_in === 'number' ? body.expires_in : undefined
  return {
    access,
    ...(refresh ? { refresh } : {}),
    ...(expiresIn !== undefined ? { expires: Date.now() + expiresIn * 1000 } : {}),
    ...(accountIdOf(body) ? { accountId: accountIdOf(body) } : {}),
  }
}

/** Fields shared by the device-authorization and token requests. */
function clientFields(auth: DeviceCodeAuthSpec): Record<string, string | undefined> {
  return {
    client_id: auth.clientId,
    ...(auth.clientSecret ? { client_secret: auth.clientSecret } : {}),
    ...(auth.scope ? { scope: auth.scope } : {}),
    ...(auth.audience ? { audience: auth.audience } : {}),
    ...(auth.extraParams ?? {}),
  }
}

export type DeviceAuthorization = {
  deviceCode: string
  userCode: string
  verificationUri: string
  verificationUriComplete?: string
  intervalMs: number
  expiresInMs: number
}

/** Step 1 of RFC 8628: ask the provider for a device code and user code. */
export async function requestDeviceCode(auth: DeviceCodeAuthSpec, fetchImpl: typeof fetch = globalThis.fetch): Promise<DeviceAuthorization> {
  const res = await fetchImpl(auth.deviceEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: form(clientFields(auth)).toString(),
  })
  const body = await readJson(res)
  if (!res.ok || typeof body.device_code !== 'string' || typeof body.user_code !== 'string') {
    if (typeof body.error === 'string' || !res.ok) {
      throw new OAuthError(typeof body.error === 'string' ? body.error : 'device_code_failed', `Could not start device sign-in: ${describe(res, body)}`, res.status)
    }
    throw new Error('Could not start device sign-in: the provider did not return a device code')
  }
  const verificationUri = typeof body.verification_uri === 'string' ? body.verification_uri : typeof body.verification_url === 'string' ? body.verification_url : ''
  if (!verificationUri) throw new Error('Could not start device sign-in: the provider did not return a verification URL')
  const serverInterval = typeof body.interval === 'number' && body.interval > 0 ? body.interval * 1000 : DEFAULT_POLL_MS
  const expiresIn = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in * 1000 : DEFAULT_TIMEOUT_MS
  return {
    deviceCode: body.device_code,
    userCode: body.user_code,
    verificationUri,
    ...(typeof body.verification_uri_complete === 'string' ? { verificationUriComplete: body.verification_uri_complete } : {}),
    intervalMs: Math.max(auth.pollIntervalMs ?? DEFAULT_POLL_MS, serverInterval),
    expiresInMs: auth.timeoutMs ?? expiresIn,
  }
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new OAuthError('aborted', 'Sign-in was cancelled'))
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new OAuthError('aborted', 'Sign-in was cancelled'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export type PollResult = { type: 'success'; tokens: Tokens } | { type: 'failed'; error: string }

/**
 * Step 2 of RFC 8628: poll the token endpoint until the user approves, denies, or the code
 * expires. `authorization_pending` keeps waiting; `slow_down` widens the interval.
 */
export async function pollDeviceToken(
  auth: DeviceCodeAuthSpec,
  device: DeviceAuthorization,
  options: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<PollResult> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const deadline = Date.now() + device.expiresInMs
  let intervalMs = device.intervalMs
  const body = form({
    grant_type: DEVICE_GRANT,
    device_code: device.deviceCode,
    ...clientFields(auth),
  })
  while (Date.now() < deadline) {
    if (options.signal?.aborted) return { type: 'failed', error: 'Sign-in was cancelled' }
    let res: Response
    try {
      res = await fetchImpl(auth.tokenEndpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: body.toString(),
        ...(options.signal ? { signal: options.signal } : {}),
      })
    } catch (error) {
      if (options.signal?.aborted) return { type: 'failed', error: 'Sign-in was cancelled' }
      throw error
    }
    const json = await readJson(res)
    const errorCode = typeof json.error === 'string' ? json.error : undefined
    if (!errorCode) {
      const tokens = tokensOf(json)
      if (res.ok && tokens) return { type: 'success', tokens }
      if (res.status >= 500) throw new OAuthError('server_error', `The sign-in server answered HTTP ${res.status}`, res.status)
      return { type: 'failed', error: `The sign-in server answered HTTP ${res.status}` }
    }
    if (errorCode === 'authorization_pending') {
      await abortableSleep(intervalMs, options.signal)
      continue
    }
    if (errorCode === 'slow_down') {
      const hinted = typeof json.interval === 'number' && json.interval > 0 ? json.interval * 1000 : intervalMs + 5_000
      intervalMs = Math.max(intervalMs + 1_000, hinted)
      await abortableSleep(intervalMs, options.signal)
      continue
    }
    if (errorCode === 'expired_token') return { type: 'failed', error: 'The sign-in code expired. Start again.' }
    if (errorCode === 'access_denied') return { type: 'failed', error: 'Sign-in was cancelled or refused.' }
    return { type: 'failed', error: `Sign-in failed: ${describe(res, json)}` }
  }
  return { type: 'failed', error: 'The sign-in code expired. Start again.' }
}

/** RFC 8628 sign-in method for the host's `auth.methods` array. */
export function makeDeviceMethod(auth: DeviceCodeAuthSpec, label: string) {
  return {
    type: 'oauth' as const,
    label,
    async authorize(_inputs?: unknown, options?: { signal?: AbortSignal }) {
      const fetchImpl = (...args: Parameters<typeof fetch>) => globalThis.fetch(...args)
      const device = await requestDeviceCode(auth, fetchImpl)
      const url = device.verificationUriComplete ?? device.verificationUri
      const instructions = device.verificationUriComplete
        ? `Open ${url} to approve the sign-in (code ${device.userCode}).`
        : `Open ${device.verificationUri} and enter the code ${device.userCode}.`
      return {
        url,
        instructions,
        method: 'auto' as const,
        expiresAt: Date.now() + device.expiresInMs,
        async callback(_code?: string, cbOptions?: { signal?: AbortSignal }) {
          const result = await pollDeviceToken(auth, device, {
            signal: cbOptions?.signal ?? options?.signal,
            fetchImpl,
          })
          if (result.type !== 'success') return { type: 'failed' as const, error: result.error }
          const t = result.tokens
          return {
            type: 'success' as const,
            refresh: t.refresh ?? '',
            access: t.access,
            ...(t.expires !== undefined ? { expires: t.expires } : {}),
            ...(t.accountId ? { accountId: t.accountId } : {}),
          }
        },
      }
    },
  }
}

/** Exchange a refresh token. Throws OAuthError with `signIn: "expired"` on invalid_grant. */
export async function exchangeRefresh(
  auth: DeviceCodeAuthSpec,
  refreshToken: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ access: string; refresh: string; expires?: number; accountId?: string }> {
  const res = await fetchImpl(auth.tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: form({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      ...clientFields(auth),
    }).toString(),
  })
  const body = await readJson(res)
  const errorCode = typeof body.error === 'string' ? body.error : undefined
  if (errorCode || !res.ok) {
    const code = errorCode ?? 'refresh_failed'
    const err = new OAuthError(code, `Could not renew the sign-in: ${describe(res, body)}`, res.status)
    if (code === 'invalid_grant' || code === 'invalid_token' || res.status === 401) err.signIn = 'expired'
    throw err
  }
  const tokens = tokensOf(body)
  if (!tokens) throw new OAuthError('invalid_response', 'Could not renew the sign-in: the provider returned no access token', res.status)
  return {
    access: tokens.access,
    refresh: tokens.refresh ?? refreshToken,
    ...(tokens.expires !== undefined ? { expires: tokens.expires } : {}),
    ...(tokens.accountId ? { accountId: tokens.accountId } : {}),
  }
}

export function needsRefresh(auth: AuthRecord | undefined, leadMs: number): boolean {
  if (!auth || auth.type !== 'oauth' || !auth.refresh) return false
  if (typeof auth.expires !== 'number' || auth.expires <= 0) return false
  return auth.expires - Date.now() <= leadMs
}

/** Run `fn` under the refresh lock file; returns undefined when another process holds it. */
export async function withLockRefresh<T>(
  lockDir: string,
  key: string,
  fn: () => Promise<T>,
  options?: LockOptions,
): Promise<T | undefined> {
  const lock = await withLock(lockDir, key, fn, options)
  return lock.acquired ? lock.value : undefined
}

export type RefreshContext = {
  specId: string
  auth: DeviceCodeAuthSpec
  lockDir: string
  lockOptions?: LockOptions
  client?: ClientLike
  getAuth: GetAuth
  leadMs?: number
}

/**
 * Renew an OAuth sign-in once across processes. Takes the file lock, re-reads the saved
 * auth inside it so a refresh another process already did is reused, exchanges the refresh
 * token, and saves the merged record through `client.auth.set` when available.
 */
export async function refreshUnderLock(
  ctx: RefreshContext,
  options: { force?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<AuthRecord | undefined> {
  const lead = ctx.leadMs ?? 60_000
  const before = await ctx.getAuth()
  const due = options.force || needsRefresh(before, lead)
  if (!due || !before?.refresh) return before

  const run = async (): Promise<AuthRecord | undefined> => {
    const fresh = await ctx.getAuth()
    if (!fresh?.refresh) return fresh
    if (fresh.access && fresh.access !== before.access && !needsRefresh(fresh, lead)) return fresh
    if (!options.force && !needsRefresh(fresh, lead)) return fresh
    const refreshed = await exchangeRefresh(ctx.auth, fresh.refresh, options.fetchImpl ?? globalThis.fetch)
    const next: AuthRecord = {
      ...fresh,
      ...refreshed,
      type: 'oauth',
      refresh: refreshed.refresh,
      access: refreshed.access,
    }
    try {
      await ctx.client?.auth?.set?.({ path: { id: ctx.specId }, body: next })
    } catch {
      // Saving failed: the caller still has a fresh access token for this request.
    }
    return next
  }

  // Prefer the host's own account lock when it provides one (magpie does).
  const hostLock = ctx.client?.auth?.lock
  if (typeof hostLock === 'function') {
    let ran = false
    let value: AuthRecord | undefined
    try {
      await hostLock({ path: { id: ctx.specId } }, async (stored) => {
        ran = true
        if (stored && stored.refresh && stored.access !== before.access && !needsRefresh(stored, lead)) {
          value = stored as AuthRecord
          return
        }
        value = await run()
      })
      if (ran && value) return value
    } catch {
      // Fall through to the file lock below.
    }
    if (ran && value) return value
  }

  const lock = await withLock(
    ctx.lockDir,
    `${ctx.specId}.refresh`,
    run,
    ctx.lockOptions,
  )
  if (lock.acquired) return lock.value
  // Another process is renewing right now: use whatever is saved, else the current token.
  return (await ctx.getAuth()) ?? before
}
