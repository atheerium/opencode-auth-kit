import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineProviderAuth, windowSpanSeconds, _internal } from '../dist/index.js'

const { normalizeSpec, normalizeModel, toConfigModel, normalizeQuotaResult, resolveToken, methodLabels } = _internal

const baseSpec = () => ({
  id: 'acme',
  label: 'Acme Coding Plan',
  auth: { type: 'api-key', env: ['ACME_API_KEY'], loginUrl: 'https://acme.example/keys' },
  baseUrl: 'https://api.acme.example/v1',
  models: [{ id: 'acme-coder-1', name: 'Acme Coder 1', context: 200000, output: 32000, toolCall: true, reasoning: true, input: ['text', 'image'] }],
  quota: { windows: ['5h', 'week'], fetch: async () => undefined },
})

test('normalizeSpec fills defaults and normalizes models', () => {
  const spec = normalizeSpec(baseSpec())
  assert.equal(spec.id, 'acme')
  assert.equal(spec.npm, '@ai-sdk/openai-compatible')
  assert.deepEqual(spec.models, [
    { id: 'acme-coder-1', name: 'Acme Coder 1', context: 200000, output: 32000, toolCall: true, reasoning: true, input: ['text', 'image'] },
  ])
  assert.deepEqual(spec.quota.windows, ['5h', 'week'])
  assert.equal(spec.auth.loginUrl, 'https://acme.example/keys')
})

test('normalizeSpec rejects bad input with clear errors', () => {
  assert.throws(() => normalizeSpec({ ...baseSpec(), id: 'Bad ID' }), /lowercase/)
  assert.throws(() => normalizeSpec({ ...baseSpec(), label: '' }), /label/)
  assert.throws(() => normalizeSpec({ ...baseSpec(), baseUrl: 'not a url' }), /baseUrl/)
  assert.throws(() => normalizeSpec({ ...baseSpec(), auth: { type: 'cookie-import' } }), /api-key.*device-code/)
  assert.throws(() => normalizeSpec({ ...baseSpec(), auth: { type: 'device-code' } }), /clientId/)
  assert.throws(() => normalizeSpec({ ...baseSpec(), auth: { type: 'device-code', clientId: 'x', deviceEndpoint: 'https://a/b', tokenEndpoint: 'http://' } }), /tokenEndpoint/)
  assert.throws(() => normalizeSpec({ ...baseSpec(), quota: { windows: ['5h'] } }), /quota.fetch/)
  assert.throws(
    () => normalizeSpec({ ...baseSpec(), models: [{ id: 'm' }, { id: 'm' }] }),
    /duplicate model id/,
  )
  assert.throws(() => normalizeSpec({ ...baseSpec(), models: { list: [], fetch: 'nope' } }), /models.fetch/)
})

test('toConfigModel maps kit model fields to the OpenCode config shape', () => {
  const cfg = toConfigModel(
    normalizeModel({
      id: 'm1',
      apiId: 'm-1-2026',
      context: 100000,
      output: 8000,
      reasoning: true,
      toolCall: true,
      input: ['text'],
      cost: { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 0.2 },
    }),
  )
  assert.deepEqual(cfg, {
    name: 'm1',
    id: 'm-1-2026',
    limit: { context: 100000, output: 8000 },
    reasoning: true,
    tool_call: true,
    modalities: { input: ['text'] },
    cost: { input: 1, output: 2, cache_read: 0.1, cache_write: 0.2 },
  })
})

test('window labels map to magpie window names and spans', () => {
  assert.equal(windowSpanSeconds('5h'), 18000)
  assert.equal(windowSpanSeconds('week'), 604800)
  assert.equal(windowSpanSeconds('day'), 86400)
  assert.equal(windowSpanSeconds('month'), 2592000)
  assert.equal(windowSpanSeconds('custom'), undefined)
  const result = normalizeQuotaResult({
    windows: [
      { label: '5h', usedPct: 37, resetAt: '2026-12-27T18:00:00Z' },
      { label: 'week', usedPct: 12.5, resetAt: 1798000000, display: '12% of weekly' },
    ],
    credits: { remaining: 3.75, unit: 'USD', text: '$3.75 Token Pass credit left' },
    plan: 'Pro',
  })
  assert.deepEqual(result.windows, [
    { name: '5 hours', used: 37, resetsAt: '2026-12-27T18:00:00Z', span: 18000 },
    { name: 'week', used: 12.5, resetsAt: 1798000000, display: '12% of weekly', span: 604800 },
    { name: 'Credits', balance: 3.75, unit: 'USD', balanceText: '$3.75 Token Pass credit left' },
  ])
  assert.equal(result.plan, 'Pro')
  assert.equal(normalizeQuotaResult(undefined), undefined)
  assert.deepEqual(normalizeQuotaResult({ windows: [], credits: 42 }).windows, [
    { name: 'Credits', balance: 42, balanceText: '42' },
  ])
})

test('resolveToken prefers the host auth over env, and falls back to env', () => {
  const spec = normalizeSpec(baseSpec())
  const previous = process.env.ACME_API_KEY
  process.env.ACME_API_KEY = 'env-key'
  try {
    assert.equal(resolveToken({ type: 'api', key: 'saved-key' }, spec), 'saved-key')
    assert.equal(resolveToken(undefined, spec), 'env-key')
    assert.equal(resolveToken({ type: 'oauth', access: 'oauth-token' }, spec), 'oauth-token')
    delete process.env.ACME_API_KEY
    assert.equal(resolveToken(undefined, spec), undefined)
  } finally {
    if (previous === undefined) delete process.env.ACME_API_KEY
    else process.env.ACME_API_KEY = previous
  }
})

test('api-key plugin: config hook, methods, keysUrl and loader', async () => {
  const plugin = defineProviderAuth(baseSpec())
  assert.equal(plugin.providerId, 'acme')
  const hooks = await plugin({})
  assert.equal(hooks.auth.provider, 'acme')
  assert.deepEqual(hooks.auth.methods, [{ type: 'api', label: 'Acme Coding Plan API key' }])
  assert.equal(hooks.auth.keysUrl, 'https://acme.example/keys')
  assert.equal(hooks.auth.usage instanceof Function, true)
  assert.equal(hooks.provider, undefined)

  const cfg = {}
  await hooks.config(cfg)
  assert.deepEqual(cfg.provider.acme, {
    name: 'Acme Coding Plan',
    npm: '@ai-sdk/openai-compatible',
    api: 'https://api.acme.example/v1',
    env: ['ACME_API_KEY'],
    models: {
      'acme-coder-1': {
        name: 'Acme Coder 1',
        limit: { context: 200000, output: 32000 },
        reasoning: true,
        tool_call: true,
        modalities: { input: ['text', 'image'] },
      },
    },
  })

  // existing provider config is not overwritten
  const existing = { provider: { acme: { custom: true } } }
  await hooks.config(existing)
  assert.deepEqual(existing.provider.acme, { custom: true })

  const loader = await hooks.auth.loader(async () => ({ type: 'api', key: 'sk-test' }))
  assert.deepEqual(loader, { baseURL: 'https://api.acme.example/v1', apiKey: 'sk-test' })
  assert.deepEqual(await hooks.auth.loader(async () => undefined), {})
})

test('api-key plugin: method labels are configurable', () => {
  const spec = normalizeSpec({ ...baseSpec(), auth: { type: 'api-key', label: 'Acme token', placeholder: 'acme-…' } })
  assert.deepEqual(methodLabels(spec).keyLabel, 'Acme token')
  assert.equal(spec.auth.placeholder, 'acme-…')
})

test('usage hook calls quota.fetch with the token and normalizes the result', async () => {
  let seenToken
  let seenCtx
  const plugin = defineProviderAuth({
    ...baseSpec(),
    quota: {
      windows: ['5h'],
      fetch: async (token, ctx) => {
        seenToken = token
        seenCtx = ctx
        return { windows: [{ label: '5h', usedPct: 25, resetAt: '2026-12-27T18:00:00Z' }], plan: 'Pro' }
      },
    },
  })
  const hooks = await plugin({})
  const usage = await hooks.auth.usage(async () => ({ type: 'api', key: 'sk-quota' }))
  assert.equal(seenToken, 'sk-quota')
  assert.equal(seenCtx.providerId, 'acme')
  assert.equal(typeof seenCtx.fetch, 'function')
  assert.deepEqual(usage, { plan: 'Pro', windows: [{ name: '5 hours', used: 25, resetsAt: '2026-12-27T18:00:00Z', span: 18000 }] })

  const empty = await hooks.auth.usage(async () => undefined)
  assert.deepEqual(empty, { error: 'Not signed in', windows: [] })
})

test('usage hook turns undefined into an empty window list and errors into { error }', async () => {
  const noQuota = await defineProviderAuth({ ...baseSpec(), quota: { windows: [], fetch: async () => undefined } })({})
  assert.deepEqual(await noQuota.auth.usage(async () => ({ type: 'api', key: 'k' })), { windows: [] })

  const failing = await defineProviderAuth({
    ...baseSpec(),
    quota: { windows: ['week'], fetch: async () => { throw new Error('Acme answered 500') } },
  })({})
  assert.deepEqual(await failing.auth.usage(async () => ({ type: 'api', key: 'k' })), { error: 'Acme answered 500', windows: [] })

  const omitted = await defineProviderAuth({ ...baseSpec(), quota: undefined })({})
  assert.equal(omitted.auth.usage, undefined)
})

test('models.fetch hook lists live models and falls back to static models on failure', async () => {
  const plugin = defineProviderAuth({
    ...baseSpec(),
    models: {
      list: baseSpec().models,
      fetch: async (token) => {
        assert.equal(token, 'sk-live')
        return [
          { id: 'acme-coder-1', name: 'Acme Coder 1 (live)', context: 128000, output: 16000 },
          { id: 'acme-coder-2', name: 'Acme Coder 2', context: 1000000 },
        ]
      },
    },
  })
  const hooks = await plugin({})
  assert.equal(hooks.provider.id, 'acme')
  const provider = { models: { 'acme-coder-1': { name: 'Acme Coder 1', limit: { context: 200000, output: 32000 }, tool_call: true } } }
  const live = await hooks.provider.models(provider, { auth: { type: 'api', key: 'sk-live' } })
  assert.equal(live['acme-coder-1'].name, 'Acme Coder 1 (live)')
  assert.deepEqual(live['acme-coder-1'].limit, { context: 128000, output: 16000 })
  assert.equal(live['acme-coder-1'].tool_call, true)
  assert.equal(live['acme-coder-2'].name, 'Acme Coder 2')
  assert.deepEqual(live['acme-coder-2'].limit, { context: 1000000, output: 32000 })

  const failing = await defineProviderAuth({
    ...baseSpec(),
    models: { list: baseSpec().models, fetch: async () => { throw new Error('offline') } },
  })({})
  assert.equal(await failing.provider.models(provider, { auth: { type: 'api', key: 'sk' } }), provider.models)
})

test('quota reader sees the provider context and env fallback is used when no auth is saved', async () => {
  process.env.ACME_API_KEY = 'env-token'
  const lockDir = await mkdtemp(join(tmpdir(), 'oak-normalize-'))
  try {
    const hooks = await defineProviderAuth({
      ...baseSpec(),
      lockDir,
      quota: { windows: ['week'], fetch: async (token) => ({ windows: [], plan: token }) },
    })({})
    const usage = await hooks.auth.usage(async () => undefined)
    assert.equal(usage.plan, 'env-token')
  } finally {
    delete process.env.ACME_API_KEY
    await rm(lockDir, { recursive: true, force: true })
  }
})
