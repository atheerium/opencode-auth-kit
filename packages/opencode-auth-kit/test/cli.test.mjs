import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js')

async function runCli(args, options = {}) {
  try {
    const { stdout, stderr } = await run(process.execPath, [cli, ...args], { ...options })
    return { code: 0, stdout, stderr }
  } catch (error) {
    return { code: error.code ?? 1, stdout: error.stdout ?? '', stderr: error.stderr ?? '' }
  }
}

test('create-opencode-auth-plugin writes a working api-key plugin skeleton', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oak-cli-'))
  try {
    const result = await runCli(['acme', '--dir', dir, '--label', 'Acme Coding Plan', '--base-url', 'https://api.acme.example/v1/'])
    assert.equal(result.code, 0, result.stderr)
    assert.match(result.stdout, /Created/)

    const folder = join(dir, 'acme-auth')
    const pkg = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'))
    assert.equal(pkg.name, 'acme-auth')
    assert.equal(pkg.type, 'module')
    assert.equal(pkg.main, './dist/index.js')
    assert.equal(pkg.dependencies['opencode-auth-kit'], '^0.1.0')
    assert.deepEqual(pkg.keywords.slice(0, 4), ['opencode', 'opencode-plugin', 'opencode-provider', 'magpie'])
    assert.ok(pkg.magpie.summary.en.includes('Acme Coding Plan'))

    const index = await readFile(join(folder, 'src', 'index.ts'), 'utf8')
    assert.match(index, /import \{ defineProviderAuth \} from 'opencode-auth-kit'/)
    assert.match(index, /id: 'acme'/)
    assert.match(index, /type: 'api-key'/)
    assert.match(index, /env: \['ACME_API_KEY'\]/)
    assert.match(index, /baseUrl: BASE_URL/)
    assert.match(index, /const BASE_URL = 'https:\/\/api\.acme\.example\/v1'/)
    assert.match(index, /windows: \['5h', 'week'\]/)
    assert.match(index, /fetch: async \(_token, _ctx\)/)

    const readme = await readFile(join(folder, 'README.md'), 'utf8')
    assert.match(readme, /Acme Coding Plan/)
    assert.match(readme, /magpie plugin login acme/)

    const tsconfig = JSON.parse(await readFile(join(folder, 'tsconfig.json'), 'utf8'))
    assert.equal(tsconfig.compilerOptions.module, 'NodeNext')
    assert.equal(tsconfig.compilerOptions.strict, true)

    const testFile = await readFile(join(folder, 'test', 'index.test.mjs'), 'utf8')
    assert.match(testFile, /plugin\.providerId, 'acme'/)
    assert.ok((await stat(join(folder, 'test', 'index.test.mjs'))).isFile())
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('create-opencode-auth-plugin --device-code writes the device-code skeleton', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oak-cli-'))
  try {
    const result = await runCli(['acme-code', '--dir', dir, '--device-code'])
    assert.equal(result.code, 0, result.stderr)
    const index = await readFile(join(dir, 'acme-code-auth', 'src', 'index.ts'), 'utf8')
    assert.match(index, /type: 'device-code'/)
    assert.match(index, /deviceEndpoint:/)
    assert.match(index, /tokenEndpoint:/)
    assert.match(index, /clientId:/)
    assert.match(index, /scope:/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('create-opencode-auth-plugin refuses to overwrite an existing folder', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oak-cli-'))
  try {
    assert.equal((await runCli(['acme', '--dir', dir])).code, 0)
    await writeFile(join(dir, 'acme-auth', 'README.md'), 'keep me')
    const second = await runCli(['acme', '--dir', dir])
    assert.equal(second.code, 1)
    assert.match(second.stderr, /already exists/)
    assert.equal(await readFile(join(dir, 'acme-auth', 'README.md'), 'utf8'), 'keep me')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the generated skeleton builds and passes its own test', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oak-cli-build-'))
  try {
    const result = await runCli(['acme', '--dir', dir, '--base-url', 'https://api.acme.example/v1'])
    assert.equal(result.code, 0, result.stderr)
    const folder = join(dir, 'acme-auth')
    // Resolve opencode-auth-kit and the build tools from this workspace without publishing.
    const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
    await symlink(join(repoRoot, 'node_modules'), join(folder, 'node_modules'), 'dir')
    const env = { ...process.env }
    delete env.NODE_TEST_CONTEXT // the outer test runner sets this; the nested report needs a clean env
    const { stdout } = await run('npm', ['test'], { cwd: folder, env })
    assert.match(stdout, /pass 1/)
    assert.match(stdout, /fail 0/)
    const built = await stat(join(folder, 'dist', 'index.js'))
    assert.ok(built.isFile())
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('create-opencode-auth-plugin validates the id and base URL', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oak-cli-'))
  try {
    const badId = await runCli(['Not A Slug', '--dir', dir])
    assert.equal(badId.code, 1)
    assert.match(badId.stderr, /lowercase/)
    const badUrl = await runCli(['acme', '--dir', dir, '--base-url', 'nope'])
    assert.equal(badUrl.code, 1)
    assert.match(badUrl.stderr, /--base-url/)
    const missing = await runCli([])
    assert.equal(missing.code, 1)
    assert.match(missing.stderr, /Usage:/)
    const help = await runCli(['--help'])
    assert.equal(help.code, 0)
    assert.match(help.stdout, /Usage:/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
