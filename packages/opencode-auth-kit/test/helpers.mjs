import { createServer } from 'node:http'

/** A tiny local HTTP server for tests; no external network is ever touched. */
export async function startServer(handler) {
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', async () => {
      const body = Buffer.concat(chunks).toString('utf8')
      const url = new URL(req.url, 'http://127.0.0.1')
      try {
        const out = await handler({ req, res, url, body, method: req.method })
        if (out === undefined) return
        const [status, payload, headers] = out
        res.writeHead(status ?? 200, { 'content-type': 'application/json', ...(headers ?? {}) })
        res.end(typeof payload === 'string' ? payload : JSON.stringify(payload ?? {}))
      } catch (error) {
        res.writeHead(500, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: 'test_server_error', message: String(error) }))
      }
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  return {
    url: `http://127.0.0.1:${port}`,
    async close() {
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

export function parseForm(body) {
  return Object.fromEntries(new URLSearchParams(body))
}

export function json(status, payload, headers) {
  return [status, payload, headers]
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** In-memory host auth store that mimics client.auth.set / getAuth for one account. */
export function makeAuthStore(initial) {
  let stored = initial ? { ...initial } : undefined
  const saves = []
  const client = {
    auth: {
      async set({ path, body }) {
        saves.push({ path, body })
        stored = { ...body }
      },
    },
  }
  return {
    client,
    saves,
    getAuth: async () => (stored ? { ...stored } : undefined),
    set(value) {
      stored = value ? { ...value } : undefined
    },
  }
}
