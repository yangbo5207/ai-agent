// Manual, offline: node apps/web/dev/http-session.check.mjs
// Loads the real TypeScript client with an in-memory browser and mocked transport.
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const axios = require('axios')
const originalRequest = axios.request
const response = (status, data) => ({ status, data })
const ok = (data) => ({ ok: true, data })
const denied = (code = 'AUTH.UNAUTHORIZED') => ({ ok: false, error: { code, message: 'Denied' } })

function harness() {
  const storage = new Map()
  const window = Object.assign(new EventTarget(), { localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  } })
  const cache = new Map()
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports
    const module = { exports: {} }
    cache.set(filename, module)
    const source = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText
    const dependency = (name) => {
      if (name === '@/auth/client-session') return load(resolve(here, '../src/auth/client-session.ts'))
      if (name === '@/env.client') return { getWebClientEnv: () => ({ NEXT_PUBLIC_API_BASE_URL: 'https://api.example.test' }) }
      if (name === '@/env.server') return { getWebServerEnv: () => ({ API_BASE_URL: 'https://api.example.test' }) }
      if (name === '@repo/contracts') return load(resolve(here, '../../../packages/contracts/src/auth/web-token-refresh.contract.ts'))
      if (name.startsWith('.')) return load(resolve(dirname(filename), `${name}.ts`))
      return require(name)
    }
    runInNewContext(source, { module, exports: module.exports, require: dependency, window, Event, crypto: webcrypto, Blob, FormData }, { filename })
    return module.exports
  }
  const session = load(resolve(here, '../src/auth/client-session.ts'))
  const initial = {
    accessToken: 'access-1', refreshToken: 'refresh-1',
    session: { userId: 'user-1', sessionId: 'session-1', app: 'web', roles: ['web_user'], expiresAtMs: Date.now() + 60_000 },
  }
  session.saveClientSession(initial)
  return { ...session, initial, ...load(resolve(here, '../src/lib/http.ts')) }
}

const renewed = (initial) => ({ ...initial, accessToken: 'access-2', refreshToken: 'refresh-2', tokenType: 'Bearer', expiresInSec: 60, refreshExpiresInSec: 3600 })
const isRefresh = (config) => config.url === '/auth/web/token/refresh'
const transportResponse = (config, status, body) => response(status, config.responseType === 'blob' ? new Blob([JSON.stringify(body)]) : body)

try {
  for (const blob of [false, true]) {
    const invoke = (client) => blob ? client.http.getRaw('/resource') : client.http.get('/resource')
    // Temporary renewal failures must preserve both JSON and image-download sessions.
    for (const outcome of ['network', 'server', 'malformed', 'mismatched-session']) {
      const client = harness()
      axios.request = async (config) => {
        if (!isRefresh(config)) return transportResponse(config, 401, denied())
        if (outcome === 'network') throw new axios.AxiosError('Offline', 'ERR_NETWORK')
        if (outcome === 'server') return response(503, denied('AUTH.REFRESH_TOKEN_INVALID'))
        if (outcome === 'malformed') return response(200, '<html>Proxy error</html>')
        return response(200, ok({ ...renewed(client.initial), session: { ...client.initial.session, userId: 'wrong-user' } }))
      }
      await assert.rejects(invoke(client), (error) => error.retryable === true)
      assert.equal(client.readClientSession().accessToken, 'access-1')
    }

    for (const outcome of ['network', 'server', 'malformed']) {
      const client = harness()
      axios.request = async () => {
        if (outcome === 'network') throw new axios.AxiosError('Offline', 'ERR_NETWORK')
        return response(outcome === 'server' ? 503 : 401, blob ? new Blob(['invalid']) : 'invalid')
      }
      await assert.rejects(invoke(client), (error) => error.retryable === true)
      assert.equal(client.readClientSession().accessToken, 'access-1')
    }

    for (const code of ['AUTH.REFRESH_TOKEN_INVALID', 'AUTH.REFRESH_TOKEN_REPLAYED', 'AUTH.SESSION_REVOKED']) {
      const client = harness()
      axios.request = async (config) => transportResponse(config, 401, denied(isRefresh(config) ? code : 'AUTH.UNAUTHORIZED'))
      await assert.rejects(invoke(client))
      assert.equal(client.readClientSession(), null)
    }

    // The original refresh's rejection cannot clear a newer token or another account.
    for (const changeAccount of [false, true]) {
      const client = harness()
      const replacement = renewed(client.initial)
      if (changeAccount) replacement.session = { ...replacement.session, userId: 'user-2', sessionId: 'session-2' }
      axios.request = async (config) => {
        if (isRefresh(config)) {
          client.saveClientSession(replacement)
          return response(401, denied('AUTH.REFRESH_TOKEN_INVALID'))
        }
        return config.headers.authorization === 'Bearer access-1'
          ? transportResponse(config, 401, denied()) : transportResponse(config, 200, ok('success'))
      }
      if (changeAccount) await assert.rejects(invoke(client))
      else await invoke(client)
      assert.equal(client.readClientSession().accessToken, 'access-2')
      assert.equal(client.readClientSession().session.userId, replacement.session.userId)
    }

    // A normal resource request may also finish after credentials or accounts change.
    for (const changeAccount of [false, true]) {
      const client = harness()
      const replacement = renewed(client.initial)
      if (changeAccount) replacement.session = { ...replacement.session, userId: 'user-2', sessionId: 'session-2' }
      axios.request = async (config) => {
        assert.equal(isRefresh(config), false)
        if (config.headers.authorization !== 'Bearer access-1') return transportResponse(config, 200, ok('success'))
        client.saveClientSession(replacement)
        return transportResponse(config, 401, denied())
      }
      if (changeAccount) await assert.rejects(invoke(client))
      else await invoke(client)
      assert.equal(client.readClientSession().accessToken, 'access-2')
      assert.equal(client.readClientSession().session.userId, replacement.session.userId)
    }

    const rejected = harness()
    axios.request = async (config) => isRefresh(config)
      ? response(200, ok(renewed(rejected.initial))) : transportResponse(config, 401, denied())
    await assert.rejects(invoke(rejected))
    assert.equal(rejected.readClientSession(), null)

    const client = harness()
    let refreshes = 0
    axios.request = async (config) => {
      if (isRefresh(config)) {
        refreshes += 1
        await Promise.resolve()
        return response(200, ok(renewed(client.initial)))
      }
      return config.headers.authorization === 'Bearer access-1'
        ? transportResponse(config, 401, denied()) : transportResponse(config, 200, ok('success'))
    }
    await Promise.all([invoke(client), invoke(client), invoke(client)])
    assert.equal(refreshes, 1)
    assert.equal(client.readClientSession().accessToken, 'access-2')
  }
  console.log('HTTP session regression checks passed.')
} finally {
  axios.request = originalRequest
}
