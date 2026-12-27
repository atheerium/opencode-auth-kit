import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import * as mod from '../dist/index.js'

const plugin = mod.default
const BASE = 'https://ai-gateway.vercel.sh/v1'

async function startGateway(handler) {
  const calls = []
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    calls.push({ path: url.pathname, headers: req.headers, method: req.method })
    const out = handler({ path: url.pathname, headers: req.headers, method: req.method })
    const [status, payload] = out
    res.writeHead(status ?? 200, { 'content-type': 'application/json' })
    res.end(typeof payload === 'string' ? payload : JSON.stringify(payload ?? {}))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const original = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(`${BASE}/`)) throw new Error(`test blocked an unexpected network call: ${url}`)
    return original(url.replace(BASE, base), init)
  }
  return {
    calls,
    async close() {
      globalThis.fetch = original
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

async function withGateway(handler, fn) {
  const gateway = await startGateway(handler)
  try {
    return await fn(gateway)
  } finally {
    await gateway.close()
  }
}

const FEATURED_IDS = [
  'moonshotai/kimi-k3',
  'moonshotai/kimi-k3.1-pro',
  'zai/glm-5.3',
  'zai/glm-5.3-flash',
  'zai/glm-5.4',
  'deepseek/deepseek-v4.1-flash',
  'deepseek/deepseek-v4.1-flash-1017',
  'deepseek/deepseek-v4.1-flash-1214',
  'amazon/ergo-1.0',
]

async function hooksFor() {
  return plugin({})
}

test('the module exports only a default plugin function (magpie calls every exported function)', () => {
  assert.deepEqual(Object.keys(mod), ['default'])
  assert.equal(typeof mod.default, 'function')
  assert.equal(mod.default.providerId, 'vercel-token-pass')
})

test('config hook registers the vercel-token-pass provider with 9 models', async () => {
  const hooks = await hooksFor()
  const cfg = {}
  await hooks.config(cfg)
  const provider = cfg.provider['vercel-token-pass']
  assert.equal(provider.name, 'Vercel Token Pass')
  assert.equal(provider.npm, '@ai-sdk/openai')
  assert.equal(provider.api, BASE)
  assert.deepEqual(provider.env, ['AI_GATEWAY_API_KEY', 'VERCEL_TOKEN_PASS_API_KEY'])
  assert.deepEqual(Object.keys(provider.models).sort(), [...FEATURED_IDS].sort())
  assert.deepEqual(provider.models['deepseek/deepseek-v4.1-flash'].limit, { context: 1048576, output: 32768 })
  assert.equal(provider.models['deepseek/deepseek-v4.1-flash'].tool_call, true)
  assert.equal(provider.models['zai/glm-5.4'].name, 'GLM 5.4')
})

test('auth hook offers the API key method, the key page and a loader', async () => {
  const hooks = await hooksFor()
  assert.equal(hooks.auth.provider, 'vercel-token-pass')
  assert.deepEqual(hooks.auth.methods, [
    { type: 'api', label: 'Vercel AI Gateway API key (Token Pass)', placeholder: 'vck_…' },
  ])
  assert.equal(hooks.auth.keysUrl, 'https://vercel.com/docs/ai-gateway/authentication-and-byok/api-keys')
  assert.equal(hooks.auth.refresh, undefined)
  assert.equal(typeof hooks.auth.loader, 'function')
  assert.equal(typeof hooks.auth.usage, 'function')

  const loader = await hooks.auth.loader(async () => ({ type: 'api', key: 'vck_saved' }))
  assert.deepEqual(loader, { baseURL: BASE, apiKey: 'vck_saved' })
})

test('loader falls back to AI_GATEWAY_API_KEY and returns {} when no key exists', async () => {
  const hooks = await hooksFor()
  const savedGateway = process.env.AI_GATEWAY_API_KEY
  const savedPass = process.env.VERCEL_TOKEN_PASS_API_KEY
  delete process.env.AI_GATEWAY_API_KEY
  delete process.env.VERCEL_TOKEN_PASS_API_KEY
  try {
    assert.deepEqual(await hooks.auth.loader(async () => undefined), {})
    process.env.AI_GATEWAY_API_KEY = 'vck_env'
    assert.equal((await hooks.auth.loader(async () => undefined)).apiKey, 'vck_env')
    process.env.VERCEL_TOKEN_PASS_API_KEY = 'vck_pass_env'
    assert.equal((await hooks.auth.loader(async () => undefined)).apiKey, 'vck_env')
  } finally {
    if (savedGateway === undefined) delete process.env.AI_GATEWAY_API_KEY
    else process.env.AI_GATEWAY_API_KEY = savedGateway
    if (savedPass === undefined) delete process.env.VERCEL_TOKEN_PASS_API_KEY
    else process.env.VERCEL_TOKEN_PASS_API_KEY = savedPass
  }
})

test('provider.models lists the 9 featured models with live catalog limits', async () => {
  const catalog = {
    object: 'list',
    data: [
      { id: 'openai/some-other-model', name: 'Not in Token Pass', context_window: 1, max_tokens: 1 },
      {
        id: 'deepseek/deepseek-v4.1-flash',
        name: 'DeepSeek V4.1 Flash (live)',
        context_window: 777777,
        max_tokens: 12345,
        tags: ['reasoning', 'tool-use'],
        modalities: { input: ['text', 'image'] },
      },
      { id: 'zai/glm-5.3', name: 'GLM 5.3 live', context_window: 500000, max_tokens: 64000, tags: ['reasoning'], modalities: { input: ['text'] } },
    ],
  }
  await withGateway(
    ({ path }) => (path === '/models' ? [200, catalog] : [404, { error: 'not_found' }]),
    async (gateway) => {
      const hooks = await hooksFor()
      const cfg = {}
      await hooks.config(cfg)
      const provider = { models: cfg.provider['vercel-token-pass'].models }
      const list = await hooks.provider.models(provider, { auth: { type: 'api', key: 'vck_test' } })

      assert.equal(gateway.calls.length, 1)
      assert.equal(gateway.calls[0].path, '/models')
      assert.equal(gateway.calls[0].headers.authorization, 'Bearer vck_test')

      assert.deepEqual(Object.keys(list).sort(), [...FEATURED_IDS].sort())
      assert.equal(list['openai/some-other-model'], undefined)
      assert.equal(list['deepseek/deepseek-v4.1-flash'].name, 'DeepSeek V4.1 Flash (live)')
      assert.deepEqual(list['deepseek/deepseek-v4.1-flash'].limit, { context: 777777, output: 12345 })
      assert.equal(list['deepseek/deepseek-v4.1-flash'].tool_call, true)
      assert.deepEqual(list['zai/glm-5.3'].limit, { context: 500000, output: 64000 })
      assert.equal(list['zai/glm-5.3'].reasoning, true)
      // featured models missing from the catalog keep their documented defaults
      assert.equal(list['amazon/ergo-1.0'].name, 'Ergo 1.0')
      assert.deepEqual(list['amazon/ergo-1.0'].limit, { context: 1048576, output: 131072 })
    },
  )
})

test('provider.models keeps the static list when the catalog is unavailable or there is no auth', async () => {
  await withGateway(
    () => [500, { error: 'boom' }],
    async () => {
      const hooks = await hooksFor()
      const cfg = {}
      await hooks.config(cfg)
      const provider = { models: cfg.provider['vercel-token-pass'].models }
      assert.equal(await hooks.provider.models(provider, { auth: { type: 'api', key: 'vck_test' } }), provider.models)
      assert.equal(await hooks.provider.models(provider, {}), provider.models)
    },
  )
})

function approx(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`)
}

test('usage reads /v1/credits and reports the 5-hour window, the monthly allowance and the plan', async () => {
  const credits = {
    balance: '38.57',
    total_used: '4.50',
    token_pass: {
      granted: '5',
      remaining: '3.25',
      resets_at: '2027-01-01T00:00:00.000Z',
      window: {
        limit: '1',
        used: '0.25',
        started_at: '2026-12-19T05:00:00.000Z',
        resets_at: '2026-12-19T10:00:00.000Z',
      },
    },
  }
  await withGateway(
    ({ path }) => (path === '/credits' ? [200, credits] : [404, { error: 'not_found' }]),
    async (gateway) => {
      const hooks = await hooksFor()
      const usage = await hooks.auth.usage(async () => ({ type: 'api', key: 'vck_test' }))
      assert.equal(gateway.calls.length, 1)
      assert.equal(gateway.calls[0].path, '/credits')
      assert.equal(gateway.calls[0].headers.authorization, 'Bearer vck_test')
      assert.equal(usage.plan, 'Token Pass')
      assert.equal(usage.windows.length, 2)
      const [five, month] = usage.windows
      assert.equal(five.name, '5 hours')
      approx(five.used, 25)
      assert.equal(five.resetsAt, '2026-12-19T10:00:00.000Z')
      assert.equal(five.display, '$0.25 of $1.00 used this 5-hour window')
      assert.equal(five.span, 18000)
      assert.equal(month.name, 'month')
      approx(month.used, 35)
      assert.equal(month.resetsAt, '2027-01-01T00:00:00.000Z')
      assert.equal(month.display, '$3.25 of $5.00 left')
      assert.equal(month.span, 2592000)
    },
  )
})

test('usage handles Token Pass Plus (window null) with only a monthly window', async () => {
  const credits = {
    balance: '10',
    total_used: '0',
    token_pass: { granted: '20', remaining: '12.5', resets_at: '2027-01-01T00:00:00.000Z', window: null },
  }
  await withGateway(
    () => [200, credits],
    async () => {
      const hooks = await hooksFor()
      const usage = await hooks.auth.usage(async () => ({ type: 'api', key: 'vck_test' }))
      assert.equal(usage.plan, 'Token Pass Plus')
      assert.equal(usage.windows.length, 1)
      const [month] = usage.windows
      assert.equal(month.name, 'month')
      approx(month.used, 37.5)
      assert.equal(month.resetsAt, '2027-01-01T00:00:00.000Z')
      assert.equal(month.display, '$12.50 of $20.00 left')
    },
  )
})

test('usage handles the $5 plan before its first request (window not started)', async () => {
  const credits = {
    balance: '0',
    total_used: '0',
    token_pass: {
      granted: '5',
      remaining: '5',
      resets_at: '2027-01-01T00:00:00.000Z',
      window: { limit: '1', used: '0', started_at: null, resets_at: null },
    },
  }
  await withGateway(
    () => [200, credits],
    async () => {
      const hooks = await hooksFor()
      const usage = await hooks.auth.usage(async () => ({ type: 'api', key: 'vck_test' }))
      assert.equal(usage.plan, 'Token Pass')
      assert.equal(usage.windows.length, 2)
      const [five, month] = usage.windows
      assert.equal(five.name, '5 hours')
      assert.equal(five.used, 0)
      assert.equal(five.resetsAt, undefined)
      assert.equal(month.used, 0)
    },
  )
})

test('usage without an active Token Pass shows AI Gateway credits instead of windows', async () => {
  const credits = { balance: '95.50', total_used: '4.50', token_pass: null }
  await withGateway(
    () => [200, credits],
    async () => {
      const hooks = await hooksFor()
      const usage = await hooks.auth.usage(async () => ({ type: 'api', key: 'vck_test' }))
      assert.equal(usage.windows.length, 1)
      assert.equal(usage.windows[0].name, 'Credits')
      assert.equal(usage.windows[0].balance, 95.5)
      assert.equal(usage.windows[0].unit, 'USD')
      assert.match(usage.windows[0].balanceText, /\$95\.50 AI Gateway credits/)
      assert.equal(usage.plan, undefined)
    },
  )
})

test('usage copes with a response that omits granted or has an unreadable remaining', async () => {
  await withGateway(
    () => [200, { balance: '1', token_pass: { remaining: '3', resets_at: '2027-01-01T00:00:00.000Z', window: null } }],
    async () => {
      const hooks = await hooksFor()
      const usage = await hooks.auth.usage(async () => ({ type: 'api', key: 'vck_test' }))
      assert.equal(usage.plan, 'Token Pass Plus')
      assert.equal(usage.windows[0].name, 'month')
      assert.equal(usage.windows[0].used, undefined)
      assert.equal(usage.windows[0].display, '$3.00 Token Pass credit left')
      assert.equal(usage.windows[0].resetsAt, '2027-01-01T00:00:00.000Z')
      assert.equal(usage.windows[1].name, 'Credits')
    },
  )
  await withGateway(
    () => [200, { balance: '2.5', token_pass: { remaining: null, resets_at: '2027-01-01T00:00:00.000Z', window: null } }],
    async () => {
      const hooks = await hooksFor()
      const usage = await hooks.auth.usage(async () => ({ type: 'api', key: 'vck_test' }))
      assert.equal(usage.windows.length, 1)
      assert.equal(usage.windows[0].name, 'Credits')
      assert.equal(usage.windows[0].balance, 2.5)
    },
  )
})

test('usage reports clear errors for 401 and 500 without leaking the key', async () => {
  await withGateway(
    () => [401, { error: { message: 'invalid key' } }],
    async () => {
      const hooks = await hooksFor()
      const usage = await hooks.auth.usage(async () => ({ type: 'api', key: 'vck_secret_value' }))
      assert.equal(usage.windows.length, 0)
      assert.match(usage.error, /HTTP 401/)
      assert.ok(!usage.error.includes('vck_secret_value'))
    },
  )
  await withGateway(
    () => [500, { error: 'boom' }],
    async () => {
      const hooks = await hooksFor()
      const usage = await hooks.auth.usage(async () => ({ type: 'api', key: 'vck_test' }))
      assert.equal(usage.windows.length, 0)
      assert.match(usage.error, /HTTP 500/)
    },
  )
})

test('usage reports not signed in when no key is available', async () => {
  const savedGateway = process.env.AI_GATEWAY_API_KEY
  const savedPass = process.env.VERCEL_TOKEN_PASS_API_KEY
  delete process.env.AI_GATEWAY_API_KEY
  delete process.env.VERCEL_TOKEN_PASS_API_KEY
  try {
    const hooks = await hooksFor()
    const usage = await hooks.auth.usage(async () => undefined)
    assert.deepEqual(usage, { error: 'Not signed in', windows: [] })
  } finally {
    if (savedGateway !== undefined) process.env.AI_GATEWAY_API_KEY = savedGateway
    if (savedPass !== undefined) process.env.VERCEL_TOKEN_PASS_API_KEY = savedPass
  }
})
