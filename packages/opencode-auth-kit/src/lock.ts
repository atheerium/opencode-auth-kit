import { mkdir, open, stat, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * A small cross-process lock file (O_CREAT|O_EXCL) used only to serialise token refreshes.
 * It is not a token store: tokens stay in the host's own auth file.
 */

export type LockOptions = {
  /** A lock older than this (ms) is treated as abandoned by a crashed process. */
  staleMs?: number
  /** How long to wait for the lock before giving up (ms). */
  timeoutMs?: number
  /** Poll interval while waiting (ms). */
  waitMs?: number
}

export type LockResult<T> = { acquired: true; value: T } | { acquired: false }

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function defaultLockDir(): string {
  return process.env.OPENCODE_AUTH_KIT_LOCK_DIR || join(tmpdir(), 'opencode-auth-kit')
}

export function lockPath(lockDir: string, key: string): string {
  return join(lockDir, `${key.replace(/[^A-Za-z0-9._-]/g, '_')}.lock`)
}

export async function withLock<T>(
  lockDir: string,
  key: string,
  fn: () => Promise<T>,
  options: LockOptions = {},
): Promise<LockResult<T>> {
  const staleMs = options.staleMs ?? 120_000
  const timeoutMs = options.timeoutMs ?? 15_000
  const waitMs = options.waitMs ?? 75
  const file = lockPath(lockDir, key)
  await mkdir(lockDir, { recursive: true, mode: 0o700 })

  const deadline = Date.now() + timeoutMs
  let handle: Awaited<ReturnType<typeof open>> | undefined
  for (;;) {
    try {
      handle = await open(file, 'wx', 0o600)
      break
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'EEXIST') throw error
      // An abandoned lock (crashed process) must not block refresh forever.
      try {
        const info = await stat(file)
        if (Date.now() - info.mtimeMs > staleMs) {
          await unlink(file).catch(() => {})
          continue
        }
      } catch {
        continue
      }
      if (Date.now() >= deadline) return { acquired: false }
      await sleep(Math.min(waitMs, Math.max(1, deadline - Date.now())))
    }
  }

  try {
    await handle.writeFile(JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
    return { acquired: true, value: await fn() }
  } finally {
    await handle.close().catch(() => {})
    await unlink(file).catch(() => {})
  }
}
