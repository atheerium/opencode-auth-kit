import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineProviderAuth, _internal } from '../dist/index.js'
import { startServer, parseForm, makeAuthStore, sleep } from './helpers.mjs'

const { withLock, withLockRefresh, lockPath, exchangeRefresh, requestDeviceCode } = _internal

async function makeLockDir() {
  return mkdtemp(join(tmpdir(), 'oak-lock-'))
}

/** Builds a local OAuth device-code server and returns its URL plus recorded state. */
async function makeOAuthServer(options = {}) {
  const state = {
    deviceCalls: [],
    pollCalls: [],
    refreshCalls: [],
    chatCalls: [],
    pollMode: options.pollMode ?? 'pending-then-ok',
    refreshStatus: options.refreshStatus ?? 200,
    refreshDelayMs: options.refreshDelayMs ?? 0,
    chatFailToken: options.chatFailToken ?? undefined,
    tokenCounter: options.tokenCounter ?? 0,
  }
  const server = await startServer(async ({ url, body, req, method }) => {
    const form = parseForm(body)
    if (url.pathname === '/device/code' && method === 'POST') {
      state.deviceCalls.push(form)
      return [200, {
        device_code: 'dev-1',
        user_code: 'ABCD-EFGH',
        verification_uri: `${serverUrl}/device`,
        verification_uri_complete: `${serverUrl}/device?user_code=ABCD-EFGH`,
        interval: 0.01,
        expires_in: 2,
      }]
    }
    if (url.pathname === '/token' && method === 'POST') {
      if (form.grant_type === 'refresh_token') {
        state.refreshCalls.push(form)
        if (state.refreshDelayMs) await sleep(state.refreshDelayMs)
        if (state.refreshStatus !== 200 || options.refreshMode === 'invalid') {
          return [400, { error: 'invalid_grant', error_description: 'refresh token is invalid' }]
        }
        state.tokenCounter += 1
        const n = state.tokenCounter
        return [200, {
          access_token: `access-${n}`,
          refresh_token: `refresh-${n}`,
          expires_in: 3600,
          email: 'ada@example.com',
        }]
      }
      state.pollCalls.push(form)
      if (state.pollMode === 'pending-then-ok') {
        if (state.pollCalls.length < 3) return [400, { error: 'authorization_pending' }]
        return [200, { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600, email: 'ada@example.com' }]
      }
      if (state.pollMode === 'slow-down') {
        if (state.pollCalls.length === 1) return [400, { error: 'slow_down', interval: 0.02 }]
        return [200, { access_token: 'access-slow', refresh_token: 'refresh-slow', expires_in: 3600 }]
      }
      if (state.pollMode === 'expired') return [400, { error: 'expired_token' }]
      if (state.pollMode === 'denied') return [400, { error: 'access_denied' }]
      return [400, { error: 'authorization_pending' }]
    }
    if (url.pathname === '/chat' && method === 'POST') {
      const authorization = req.headers.authorization
      state.chatCalls.push(authorization)
      if (state.chatFailToken && authorization === `Bearer ${state.chatFailToken}`) {
        return [401, { error: 'unauthorized' }]
      }
      return [200, { auth: authorization }]
    }
    return [404, { error: 'not_found' }]
  })
  const serverUrl = server.url
  return { ...server, state }
}

function specFor(server, extra = {}) {
  return {
    id: 'acme',
    label: 'Acme Coding Plan',
    auth: {
      type: 'device-code',
      clientId: 'acme-client',
      deviceEndpoint: `${server.url}/device/code`,
      tokenEndpoint: `${server.url}/token`,
      scope: 'read write',
      pollIntervalMs: 5,
      timeoutMs: 3000,
    },
    baseUrl: `${server.url}/v1`,
    models: [{ id: 'acme-coder-1', context: 100000 }],
    lockDir: extra.lockDir,
  }
}

test('device-code flow: authorize returns url/instructions and callback polls until approved', async () => {
  const server = await makeOAuthServer()
  const lockDir = await makeLockDir()
  try {
    const hooks = await defineProviderAuth(specFor(server, { lockDir }))({})
    assert.equal(hooks.auth.provider, 'acme')
    const method = hooks.auth.methods[0]
    assert.equal(method.type, 'oauth')
    assert.match(method.label, /Sign in with Acme Coding Plan/)

    const flow = await method.authorize()
    assert.equal(flow.method, 'auto')
    assert.equal(flow.url, `${server.url}/device?user_code=ABCD-EFGH`)
    assert.match(flow.instructions, /ABCD-EFGH/)
    assert.ok(flow.expiresAt > Date.now())

    assert.equal(server.state.deviceCalls.length, 1)
    assert.deepEqual(server.state.deviceCalls[0], { client_id: 'acme-client', scope: 'read write' })

    const result = await flow.callback()
    assert.equal(result.type, 'success')
    assert.equal(result.access, 'access-1')
    assert.equal(result.refresh, 'refresh-1')
    assert.equal(result.accountId, 'ada@example.com')
    assert.ok(result.expires > Date.now())

    assert.equal(server.state.pollCalls.length, 3)
    for (const form of server.state.pollCalls) {
      assert.equal(form.grant_type, 'urn:ietf:params:oauth:grant-type:device_code')
      assert.equal(form.device_code, 'dev-1')
      assert.equal(form.client_id, 'acme-client')
      assert.equal(form.scope, 'read write')
    }
  } finally {
    await server.close()
    await rm(lockDir, { recursive: true, force: true })
  }
})

test('device-code flow: slow_down widens the poll interval and still succeeds', async () => {
  const server = await makeOAuthServer({ pollMode: 'slow-down' })
  const lockDir = await makeLockDir()
  try {
    const auth = { ...specFor(server, { lockDir }).auth, pollIntervalMs: 1, timeoutMs: 5000 }
    const hooks = await defineProviderAuth({ ...specFor(server, { lockDir }), auth })({})
    const flow = await hooks.auth.methods[0].authorize()
    const started = Date.now()
    const result = await flow.callback()
    assert.equal(result.type, 'success')
    assert.equal(result.access, 'access-slow')
    assert.equal(server.state.pollCalls.length, 2)
    // slow_down slept interval + 1000ms at minimum
    assert.ok(Date.now() - started >= 1000)
  } finally {
    await server.close()
    await rm(lockDir, { recursive: true, force: true })
  }
})

test('device-code flow: expired_token and access_denied resolve to failed with a reason', async () => {
  for (const [mode, pattern] of [['expired', /expired/], ['denied', /cancelled|refused/]]) {
    const server = await makeOAuthServer({ pollMode: mode })
    const lockDir = await makeLockDir()
    try {
      const hooks = await defineProviderAuth(specFor(server, { lockDir }))({})
      const flow = await hooks.auth.methods[0].authorize()
      const result = await flow.callback()
      assert.equal(result.type, 'failed')
      assert.match(result.error, pattern)
    } finally {
      await server.close()
      await rm(lockDir, { recursive: true, force: true })
    }
  }
})

test('device-code flow: authorize throws a clear error when the device endpoint refuses', async () => {
  const server = await startServer(() => [400, { error: 'invalid_client', error_description: 'unknown client' }])
  const lockDir = await makeLockDir()
  try {
    const hooks = await defineProviderAuth({
      ...specFor(server, { lockDir }),
      auth: { ...specFor(server, { lockDir }).auth, deviceEndpoint: `${server.url}/device/code` },
    })({})
    await assert.rejects(() => hooks.auth.methods[0].authorize(), /Could not start device sign-in/)
  } finally {
    await server.close()
    await rm(lockDir, { recursive: true, force: true })
  }
})

test('refresh hook exchanges the refresh token and marks invalid_grant as expired', async () => {
  const server = await makeOAuthServer()
  const lockDir = await makeLockDir()
  try {
    const hooks = await defineProviderAuth(specFor(server, { lockDir }))({})
    assert.equal(typeof hooks.auth.refresh, 'function')
    assert.ok(hooks.auth.refreshLead > 0)

    const next = await hooks.auth.refresh({ type: 'oauth', access: 'old', refresh: 'refresh-0', expires: 1 })
    assert.equal(next.access, 'access-1')
    assert.equal(next.refresh, 'refresh-1')
    assert.ok(next.expires > Date.now())
    assert.equal(server.state.refreshCalls.length, 1)
    assert.equal(server.state.refreshCalls[0].grant_type, 'refresh_token')
    assert.equal(server.state.refreshCalls[0].refresh_token, 'refresh-0')
    assert.equal(server.state.refreshCalls[0].client_id, 'acme-client')

    // No refresh token: nothing to renew.
    assert.equal(await hooks.auth.refresh({ type: 'oauth', access: 'old' }), undefined)

    // invalid_grant surfaces with signIn: "expired" so magpie marks the account.
    server.state.refreshStatus = 400
    const badSpec = { ...specFor(server, { lockDir }).auth }
    const hooks2 = await defineProviderAuth({ ...specFor(server, { lockDir }), auth: badSpec })({})
    await assert.rejects(
      () => hooks2.auth.refresh({ type: 'oauth', access: 'old', refresh: 'refresh-bad' }),
      (error) => error.signIn === 'expired' && error.code === 'invalid_grant',
    )
  } finally {
    await server.close()
    await rm(lockDir, { recursive: true, force: true })
  }
})

test('loader fetch refreshes an expired token, saves it via client.auth.set and sends the new bearer', async () => {
  const server = await makeOAuthServer()
  const lockDir = await makeLockDir()
  try {
    const store = makeAuthStore({ type: 'oauth', access: 'access-old', refresh: 'refresh-good', expires: Date.now() - 1000 })
    const hooks = await defineProviderAuth(specFor(server, { lockDir }))({ client: store.client })
    const loader = await hooks.auth.loader(store.getAuth)
    assert.equal(loader.baseURL, `${server.url}/v1`)

    const res = await loader.fetch(`${server.url}/chat`, {
      method: 'POST',
      headers: { authorization: 'Bearer access-old', 'content-type': 'application/json' },
      body: '{}',
    })
    assert.equal(res.status, 200)
    const payload = await res.json()
    assert.equal(payload.auth, 'Bearer access-1')
    assert.equal(server.state.refreshCalls.length, 1)
    assert.equal(store.saves.length, 1)
    assert.equal(store.saves[0].path.id, 'acme')
    assert.equal(store.saves[0].body.access, 'access-1')
    assert.equal(store.saves[0].body.refresh, 'refresh-1')
    assert.equal(store.saves[0].body.type, 'oauth')
    // static headers are still sent
    assert.equal(server.state.chatCalls.length, 1)
  } finally {
    await server.close()
    await rm(lockDir, { recursive: true, force: true })
  }
})

test('loader fetch retries once on 401 after a forced refresh', async () => {
  const server = await makeOAuthServer({ chatFailToken: 'access-bad' })
  const lockDir = await makeLockDir()
  try {
    const store = makeAuthStore({ type: 'oauth', access: 'access-bad', refresh: 'refresh-good', expires: Date.now() + 3600_000 })
    const hooks = await defineProviderAuth(specFor(server, { lockDir }))({ client: store.client })
    const loader = await hooks.auth.loader(store.getAuth)
    const res = await loader.fetch(`${server.url}/chat`, { method: 'POST', body: '{}' })
    assert.equal(res.status, 200)
    const payload = await res.json()
    assert.equal(payload.auth, 'Bearer access-1')
    assert.equal(server.state.refreshCalls.length, 1)
    assert.deepEqual(server.state.chatCalls, ['Bearer access-bad', 'Bearer access-1'])
    assert.equal(store.saves.length, 1)
    assert.equal(store.saves[0].body.access, 'access-1')
  } finally {
    await server.close()
    await rm(lockDir, { recursive: true, force: true })
  }
})

test('two agents sharing an account do not double-refresh (file lock)', async () => {
  const server = await makeOAuthServer({ refreshDelayMs: 150 })
  const lockDir = await makeLockDir()
  try {
    const store = makeAuthStore({ type: 'oauth', access: 'access-old', refresh: 'refresh-good', expires: Date.now() - 1000 })
    const spec = specFor(server, { lockDir })
    const hooksA = await defineProviderAuth(spec)({ client: store.client })
    const hooksB = await defineProviderAuth(spec)({ client: store.client })
    const loaderA = await hooksA.auth.loader(store.getAuth)
    const loaderB = await hooksB.auth.loader(store.getAuth)

    const [a, b] = await Promise.all([
      loaderA.fetch(`${server.url}/chat`, { method: 'POST', body: '{}' }),
      loaderB.fetch(`${server.url}/chat`, { method: 'POST', body: '{}' }),
    ])
    assert.equal(a.status, 200)
    assert.equal(b.status, 200)
    assert.equal((await a.json()).auth, 'Bearer access-1')
    assert.equal((await b.json()).auth, 'Bearer access-1')
    assert.equal(server.state.refreshCalls.length, 1)
    assert.equal(store.saves.length, 1)
  } finally {
    await server.close()
    await rm(lockDir, { recursive: true, force: true })
  }
})

test('the refresh hook leaves the token alone when another process holds the lock', async () => {
  const lockDir = await makeLockDir()
  try {
    const release = withLock(lockDir, 'acme-refresh', async () => {
      await sleep(200)
      return 'held'
    })
    await sleep(20)
    const value = await withLockRefresh(lockDir, 'acme-refresh', async () => 'should-not-run', { timeoutMs: 50, waitMs: 10 })
    assert.equal(value, undefined)
    assert.equal((await release).value, 'held')
    const after = await withLockRefresh(lockDir, 'acme-refresh', async () => 'ran')
    assert.equal(after, 'ran')
  } finally {
    await rm(lockDir, { recursive: true, force: true })
  }
})

test('withLock recovers a stale lock file and gives up after the timeout', async () => {
  const lockDir = await makeLockDir()
  try {
    const file = lockPath(lockDir, 'stale')
    await writeFile(file, '{"pid":1}')
    const old = new Date(Date.now() - 600_000)
    await utimes(file, old, old)
    const result = await withLock(lockDir, 'stale', async () => 'recovered', { staleMs: 1000, timeoutMs: 500 })
    assert.deepEqual(result, { acquired: true, value: 'recovered' })

    const held = withLock(lockDir, 'busy', async () => {
      await sleep(250)
      return 'first'
    })
    await sleep(20)
    const second = await withLock(lockDir, 'busy', async () => 'second', { timeoutMs: 60, waitMs: 10 })
    assert.deepEqual(second, { acquired: false })
    assert.deepEqual(await held, { acquired: true, value: 'first' })
  } finally {
    await rm(lockDir, { recursive: true, force: true })
  }
})

test('device-code spec rejects missing/unsafe pieces and accepts audience + extraParams', async () => {
  const server = await makeOAuthServer()
  const lockDir = await makeLockDir()
  try {
    const base = specFor(server, { lockDir })
    assert.throws(() => defineProviderAuth({ ...base, auth: { ...base.auth, clientId: '' } }), /clientId/)
    assert.throws(() => defineProviderAuth({ ...base, auth: { ...base.auth, deviceEndpoint: 'ftp://x/y' } }), /deviceEndpoint/)
    assert.throws(() => defineProviderAuth({ ...base, auth: { ...base.auth, extraParams: { a: 1 } } }), /extraParams/)
    const hooks = await defineProviderAuth({
      ...base,
      auth: { ...base.auth, audience: 'https://api.acme.example' },
    })({})
    const flow = await hooks.auth.methods[0].authorize()
    assert.equal(server.state.deviceCalls[0].audience, 'https://api.acme.example')
    const result = await flow.callback()
    assert.equal(result.type, 'success')
  } finally {
    await server.close()
    await rm(lockDir, { recursive: true, force: true })
  }
})

test('requestDeviceCode rejects malformed device responses without leaking anything', async () => {
  const server = await startServer(() => [200, { nope: true }])
  try {
    await assert.rejects(
      () => requestDeviceCode({ type: 'device-code', clientId: 'c', deviceEndpoint: `${server.url}/d`, tokenEndpoint: `${server.url}/t` }),
      /did not return a device code/,
    )
  } finally {
    await server.close()
  }
})
