import axios, { AxiosError, type AxiosRequestConfig, type RawAxiosRequestHeaders } from 'axios'
import { WebTokenRefreshResponseSchema, type ApiResponse, type BizCodeValue } from '@repo/contracts'
import { clearClientSession, readClientSession, saveClientRefreshSession, type StoredWebSession } from '@/auth/client-session'
import { getWebClientEnv } from '@/env.client'
import { getWebServerEnv } from '@/env.server'

const invalidSessionCodes: Set<BizCodeValue> = new Set([
  'AUTH.UNAUTHORIZED',
  'AUTH.REFRESH_TOKEN_INVALID',
  'AUTH.REFRESH_TOKEN_REPLAYED',
  'AUTH.SESSION_REVOKED',
])

type SessionIdentity = Pick<StoredWebSession['session'], 'userId' | 'sessionId'>
type RequestSession = SessionIdentity & { accessToken: string; refreshToken: string }
type HttpError = Error & { status?: number; code?: BizCodeValue; shouldRefresh?: boolean; retryable?: boolean }
export type HttpRequestConfig = AxiosRequestConfig & { idempotencyKey?: string }

// Keep authentication bookkeeping off Axios configs and out of request headers.
const requestSessions = new WeakMap<AxiosRequestConfig, RequestSession>()
const refreshPromises = new Map<string, Promise<void>>()

function retryableError(message: string) {
  return Object.assign(new Error(message), { retryable: true })
}

function isInvalidSession(error: unknown) {
  const appError = error as HttpError | null
  return appError?.status === 401 && Boolean(appError.code && invalidSessionCodes.has(appError.code))
}

function hasSameCredentials(session: StoredWebSession, identity: RequestSession) {
  return session.accessToken === identity.accessToken && session.refreshToken === identity.refreshToken
}

function requireCurrentSession(identity: SessionIdentity) {
  const storedSession = readClientSession()
  if (!storedSession || storedSession.session.userId !== identity.userId
    || storedSession.session.sessionId !== identity.sessionId) {
    throw new Error('Session changed before the request completed')
  }
  return storedSession
}

function resolveBaseURL(): string {
  if (typeof window !== 'undefined') {
    return getWebClientEnv().NEXT_PUBLIC_API_BASE_URL
  }

  return getWebServerEnv().API_BASE_URL
}

function shouldAttachAccessToken(headers: AxiosRequestConfig['headers']) {
  if (!headers || typeof headers !== 'object') {
    return true
  }

  return !Object.keys(headers).some((name) => name.toLowerCase() === 'authorization')
}

function createRequestConfig(url: string, config: HttpRequestConfig = {}): AxiosRequestConfig {
  const { idempotencyKey, ...axiosConfig } = config
  const isFormData = typeof FormData !== 'undefined' && config.data instanceof FormData
  const headers: RawAxiosRequestHeaders = {
    ...(isFormData ? {} : { 'content-type': 'application/json' }),
    ...(config.headers as RawAxiosRequestHeaders | undefined),
  }
  // Created once per user operation; authentication retries retain this header.
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
  else if (config.method?.toUpperCase() === 'POST'
    && !Object.keys(headers).some((name) => name.toLowerCase() === 'idempotency-key')) {
    headers['Idempotency-Key'] = crypto.randomUUID()
  }

  let requestSession: RequestSession | null = null
  if (typeof window !== 'undefined' && shouldAttachAccessToken(config.headers)) {
    const storedSession = readClientSession()

    if (storedSession) {
      headers.authorization = `Bearer ${storedSession.accessToken}`
      requestSession = {
        userId: storedSession.session.userId,
        sessionId: storedSession.session.sessionId,
        accessToken: storedSession.accessToken,
        refreshToken: storedSession.refreshToken,
      }
    }
  }

  const requestConfig: AxiosRequestConfig = {
    ...axiosConfig,
    baseURL: config.baseURL ?? resolveBaseURL(),
    headers,
    validateStatus: () => true,
    url,
  }
  if (requestSession) requestSessions.set(requestConfig, requestSession)
  return requestConfig
}

function shouldTryRefresh(config: AxiosRequestConfig, payload: ApiResponse<unknown>) {
  if (typeof window === 'undefined' || !requestSessions.has(config)) {
    return false
  }

  if (config.url?.includes('/auth/web/token/refresh')) {
    return false
  }

  return !payload.ok && payload.error.code === 'AUTH.UNAUTHORIZED'
}

function unwrapApiResponse<T>(config: AxiosRequestConfig, payload: unknown, status: number): T {
  if (status >= 500 || status === 408 || status === 429) {
    throw retryableError('服务暂时不可用，请稍后重试。')
  }
  if (!payload || typeof payload !== 'object' || !('ok' in payload)) {
    throw retryableError('服务响应异常，请稍后重试。')
  }
  if (payload.ok === true && 'data' in payload && status >= 200 && status < 300) return payload.data as T
  if (payload.ok !== false || !('error' in payload) || !payload.error || typeof payload.error !== 'object'
    || !('code' in payload.error) || typeof payload.error.code !== 'string'
    || !('message' in payload.error) || typeof payload.error.message !== 'string') {
    throw retryableError('服务响应异常，请稍后重试。')
  }

  const error = new Error(payload.error.message) as HttpError

  error.code = payload.error.code as BizCodeValue
  error.status = status
  error.shouldRefresh = status === 401 && shouldTryRefresh(config, payload as ApiResponse<unknown>)

  throw error
}

async function refreshClientSession(identity: RequestSession) {
  const storedSession = requireCurrentSession(identity)

  try {
    const response = await axios.request({
      baseURL: resolveBaseURL(),
      url: '/auth/web/token/refresh',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      data: { refreshToken: storedSession.refreshToken },
      validateStatus: () => true,
    })
    const latestSession = requireCurrentSession(identity)
    // A late response cannot overwrite or invalidate a separately renewed token.
    if (!hasSameCredentials(latestSession, identity)) return

    const parsed = WebTokenRefreshResponseSchema.safeParse(unwrapApiResponse({
      url: '/auth/web/token/refresh',
      method: 'POST',
    }, response.data, response.status))
    if (!parsed.success || !parsed.data.accessToken || !parsed.data.refreshToken
      || parsed.data.session.userId !== identity.userId || parsed.data.session.sessionId !== identity.sessionId) {
      throw retryableError('登录续期响应异常，请稍后重试。')
    }
    saveClientRefreshSession(parsed.data)
  } catch (error) {
    const latestSession = requireCurrentSession(identity)
    if (!hasSameCredentials(latestSession, identity)) return
    if (isInvalidSession(error)) {
      clearClientSession()
      throw error
    }
    throw retryableError('暂时无法续期登录，请稍后重试。')
  }
}

async function ensureClientRefresh(identity: RequestSession) {
  const storedSession = requireCurrentSession(identity)
  // A late 401 may belong to a token already renewed by another request.
  if (!hasSameCredentials(storedSession, identity)) return

  const key = JSON.stringify([identity.userId, identity.sessionId, identity.refreshToken])
  const pending = refreshPromises.get(key)
  if (pending) return pending

  const promise = refreshClientSession(identity).finally(() => {
    if (refreshPromises.get(key) === promise) refreshPromises.delete(key)
  })
  refreshPromises.set(key, promise)
  return promise
}

async function request<T>(config: AxiosRequestConfig, allowRefresh = true): Promise<T> {
  const requestSession = requestSessions.get(config)
  try {
    const response = await axios.request(config)
    if (requestSession) requireCurrentSession(requestSession)
    let payload: unknown = response.data
    if (config.responseType === 'blob') {
      if (response.status >= 200 && response.status < 300) return response.data as T
      try { payload = JSON.parse(await response.data.text()) } catch { payload = null }
      if (requestSession) requireCurrentSession(requestSession)
    }
    return unwrapApiResponse<T>(config, payload, response.status)
  } catch (error) {
    const appError = error as HttpError

    if (allowRefresh && appError.shouldRefresh && requestSession) {
      await ensureClientRefresh(requestSession)
      requireCurrentSession(requestSession)
      const retryHeaders = { ...((config.headers ?? {}) as RawAxiosRequestHeaders) }
      delete retryHeaders.authorization
      delete retryHeaders.Authorization
      return request<T>(createRequestConfig(config.url ?? '', {
        ...config,
        headers: retryHeaders,
      }), false)
    }

    if (requestSession && isInvalidSession(error)) {
      const currentSession = requireCurrentSession(requestSession)
      if (!hasSameCredentials(currentSession, requestSession)) {
        throw retryableError('登录凭据已更新，请重试当前操作。')
      }
      clearClientSession()
    }
    if (axios.isCancel(error)) throw error
    if (error instanceof AxiosError) {
      throw retryableError('网络连接暂时不可用，请稍后重试。')
    }

    throw error
  }
}

export const http = {
  get<T>(url: string, config?: HttpRequestConfig): Promise<T> {
    return request<T>(createRequestConfig(url, {
      ...config,
      method: 'GET',
    }))
  },
  async getRaw(url: string, config?: HttpRequestConfig): Promise<Blob> {
    const requestConfig = createRequestConfig(url, {
      ...config,
      method: 'GET',
      responseType: 'blob',
    })
    return request<Blob>(requestConfig)
  },
  post<TResponse, TRequest = unknown>(url: string, data?: TRequest, config?: HttpRequestConfig): Promise<TResponse> {
    return request<TResponse>(createRequestConfig(url, {
      ...config,
      method: 'POST',
      data,
    }))
  },
  patch<TResponse, TRequest = unknown>(url: string, data?: TRequest, config?: HttpRequestConfig): Promise<TResponse> {
    return request<TResponse>(createRequestConfig(url, {
      ...config,
      method: 'PATCH',
      data,
    }))
  },
  delete<TResponse>(url: string, config?: HttpRequestConfig): Promise<TResponse> {
    return request<TResponse>(createRequestConfig(url, {
      ...config,
      method: 'DELETE',
    }))
  },
}
