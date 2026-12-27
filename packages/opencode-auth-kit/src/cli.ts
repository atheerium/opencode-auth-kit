#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

type Options = {
  id: string
  label: string
  baseUrl: string
  kind: 'api-key' | 'device-code'
  dir: string
}

const USAGE = `Usage: create-opencode-auth-plugin <id> [options]

Writes a working provider-auth plugin skeleton in ./<id>-auth.

Options:
  --label <label>        Display name (default: "<Id> Coding Plan")
  --base-url <url>       Provider API base URL (default: https://api.example.com/v1)
  --device-code          Use the OAuth device-code flow instead of an API key
  --dir <parent>         Directory to create the folder in (default: current directory)
  -h, --help             Show this help
`

function titleCase(id: string): string {
  return id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(' ')
}

function parseArgs(argv: string[]): Options | undefined {
  let id: string | undefined
  let label: string | undefined
  let baseUrl = 'https://api.example.com/v1'
  let kind: Options['kind'] = 'api-key'
  let dir = process.cwd()

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg === '-h' || arg === '--help') {
      process.stdout.write(USAGE)
      return undefined
    }
    if (arg === '--device-code') {
      kind = 'device-code'
      continue
    }
    if (arg === '--label' || arg === '--base-url' || arg === '--dir') {
      const value = argv[++i]
      if (!value) throw new Error(`${arg} needs a value`)
      if (arg === '--label') label = value
      else if (arg === '--base-url') baseUrl = value
      else dir = resolve(value)
      continue
    }
    if (arg.startsWith('-')) throw new Error(`Unknown option ${arg}`)
    if (id) throw new Error(`Unexpected argument ${arg}`)
    id = arg
  }
  if (!id) {
    process.stderr.write(USAGE)
    process.exitCode = 1
    return undefined
  }
  id = id.trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(id)) {
    throw new Error('The provider id must use lowercase letters, digits, ".", "_" or "-" (for example "acme" or "acme-code")')
  }
  try {
    const url = new URL(baseUrl)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('protocol')
  } catch {
    throw new Error('--base-url must be a valid http(s) URL')
  }
  return { id, label: label ?? `${titleCase(id)} Coding Plan`, baseUrl: baseUrl.replace(/\/+$/, ''), kind, dir }
}

function packageJson(o: Options): string {
  const pkg = {
    name: `${o.id}-auth`,
    version: '0.1.0',
    description: `OpenCode provider plugin: ${o.label}`,
    type: 'module',
    main: './dist/index.js',
    exports: { '.': './dist/index.js' },
    types: './dist/index.d.ts',
    files: ['dist', 'README.md'],
    keywords: ['opencode', 'opencode-plugin', 'opencode-provider', 'magpie', 'magpie-plugin', 'auth', 'provider', o.id],
    license: 'MIT',
    scripts: {
      build: 'tsup src/index.ts --format esm --dts --clean',
      typecheck: 'tsc --noEmit',
      test: 'npm run build && node --test test/*.test.mjs',
    },
    dependencies: { 'opencode-auth-kit': '^0.1.0' },
    devDependencies: { '@types/node': '^22.10.0', tsup: '^8.3.5', typescript: '^5.7.2' },
    engines: { node: '>=20' },
    magpie: {
      name: o.label,
      maxConcurrency: 4,
      summary: { en: `Your ${o.label} subscription in OpenCode and magpie.` },
    },
  }
  return `${JSON.stringify(pkg, null, 2)}\n`
}

function tsconfig(): string {
  return `${JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        lib: ['ES2023'],
        types: ['node'],
        strict: true,
        skipLibCheck: true,
        declaration: true,
        outDir: 'dist',
        rootDir: 'src',
        verbatimModuleSyntax: true,
      },
      include: ['src'],
    },
    null,
    2,
  )}\n`
}

function apiKeyIndex(o: Options): string {
  const env = `${o.id.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`
  return `import { defineProviderAuth } from 'opencode-auth-kit'

const BASE_URL = '${o.baseUrl}'

export default defineProviderAuth({
  id: '${o.id}',
  label: '${o.label.replace(/'/g, "\\'")}',
  auth: {
    type: 'api-key',
    env: ['${env}'],
    loginUrl: 'https://example.com/api-keys', // TODO: where users create a key
    placeholder: '${o.id}-…',
  },
  baseUrl: BASE_URL,
  // npm: '@ai-sdk/openai-compatible', // or '@ai-sdk/openai', '@ai-sdk/anthropic', ...
  models: [
    // TODO: the plan's models. Limits come from the provider's docs or GET /models.
    { id: '${o.id}-coder-1', name: '${titleCase(o.id)} Coder 1', context: 200_000, output: 32_000, toolCall: true },
  ],
  // Optional: refresh the model list from the account. Return undefined/throw to fall back to \`models\`.
  // models: {
  //   list: [{ id: '${o.id}-coder-1', name: '${titleCase(o.id)} Coder 1', context: 200_000 }],
  //   fetch: async (token, { fetch }) => {
  //     const res = await fetch(BASE_URL + '/models', { headers: { authorization: \`Bearer \${token}\` } })
  //     if (!res.ok) return undefined
  //     const body = await res.json()
  //     return body.data.map((m) => ({ id: m.id, name: m.name, context: m.context_window }))
  //   },
  // },
  quota: {
    windows: ['5h', 'week'], // the plan's real windows; [] if none
    // TODO: read the plan's quota API. Return undefined when the plan has no quota API.
    fetch: async (_token, _ctx) => {
      return undefined
    },
  },
})
`
}

function deviceCodeIndex(o: Options): string {
  return `import { defineProviderAuth } from 'opencode-auth-kit'

const BASE_URL = '${o.baseUrl}'

export default defineProviderAuth({
  id: '${o.id}',
  label: '${o.label.replace(/'/g, "\\'")}',
  auth: {
    type: 'device-code',
    // RFC 8628 device authorization. TODO: your app's public client id and endpoints.
    clientId: 'REPLACE_ME',
    deviceEndpoint: 'https://example.com/oauth/device/code',
    tokenEndpoint: 'https://example.com/oauth/token',
    scope: 'openid profile offline_access',
    // audience: 'https://api.example.com',
    // extraParams: { resource: 'https://api.example.com' },
    pollIntervalMs: 5_000,
  },
  baseUrl: BASE_URL,
  models: [
    { id: '${o.id}-coder-1', name: '${titleCase(o.id)} Coder 1', context: 200_000, output: 32_000, toolCall: true },
  ],
  quota: {
    windows: ['5h', 'week'],
    fetch: async (_token, _ctx) => {
      return undefined
    },
  },
})
`
}

function readme(o: Options): string {
  const env = `${o.id.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`
  const signIn =
    o.kind === 'api-key'
      ? `Create an API key at the provider's dashboard, then add this plugin and sign in with it:

\`\`\`sh
magpie plugin add ./${o.id}-auth
magpie plugin login ${o.id}        # or set ${env}
\`\`\``
      : `This plugin signs in with the OAuth device-code flow:

\`\`\`sh
magpie plugin add ./${o.id}-auth
magpie plugin login ${o.id}
\`\`\``
  return `# ${o.label} provider plugin

OpenCode / magpie provider-auth plugin for **${o.label}** (provider id \`${o.id}\`), built with
[\`opencode-auth-kit\`](https://www.npmjs.com/package/opencode-auth-kit).

${signIn}

Sign-ins are stored by the host (magpie: \`~/.config/magpie/plugin-auth.json\`, OpenCode:
\`auth.json\`). The plugin never keeps a token file of its own.

## What to fill in

- \`baseUrl\` — the provider's API base URL.
- \`models\` — the plan's models and context limits (and optionally a live \`models.fetch\`).
- \`quota.fetch\` — read the plan's quota if it publishes one, else return \`undefined\`.
- \`auth\` — the real endpoints / key page / scopes.

## Develop

\`\`\`sh
npm install
npm run typecheck
npm test
npm run build
\`\`\`

See \`opencode-auth-kit\`'s \`docs/HOWTO.md\` for the full 20-minute walkthrough.
`
}

function testFile(o: Options): string {
  return `import test from 'node:test'
import assert from 'node:assert/strict'
import plugin from '../dist/index.js'

test('plugin builds the provider config and auth hooks', async () => {
  assert.equal(typeof plugin, 'function')
  assert.equal(plugin.providerId, '${o.id}')
  const hooks = await plugin({})
  const cfg = {}
  await hooks.config(cfg)
  assert.equal(cfg.provider['${o.id}'].api, '${o.baseUrl}')
  assert.ok(Object.keys(cfg.provider['${o.id}'].models).length > 0)
  assert.equal(hooks.auth.provider, '${o.id}')
  assert.ok(Array.isArray(hooks.auth.methods))
  assert.equal(typeof hooks.auth.loader, 'function')
})
`
}

async function main(): Promise<void> {
  let options: Options | undefined
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
    return
  }
  if (!options) return

  const o = options
  const folder = join(o.dir, `${o.id}-auth`)
  if (existsSync(folder)) {
    process.stderr.write(`${folder} already exists; choose another id or --dir\n`)
    process.exitCode = 1
    return
  }
  await mkdir(join(folder, 'src'), { recursive: true })
  await mkdir(join(folder, 'test'), { recursive: true })
  await writeFile(join(folder, 'package.json'), packageJson(o))
  await writeFile(join(folder, 'tsconfig.json'), tsconfig())
  await writeFile(join(folder, 'src', 'index.ts'), o.kind === 'api-key' ? apiKeyIndex(o) : deviceCodeIndex(o))
  await writeFile(join(folder, 'README.md'), readme(o))
  await writeFile(join(folder, 'test', 'index.test.mjs'), testFile(o))
  process.stdout.write(
    `Created ${folder}\n\nNext:\n  cd ${folder}\n  npm install\n  npm test\n  # fill in auth, models and quota.fetch in src/index.ts\n`,
  )
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
  process.exitCode = 1
})
