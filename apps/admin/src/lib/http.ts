import axios, { AxiosError, type AxiosRequestConfig, type RawAxiosRequestHeaders } from 'axios'
import type { ApiResponse, AdminTokenRefreshResponse, BizCodeValue } from '@repo/contracts'
import { clearClientSession, readClientSession, saveClientRefreshSession, type StoredAdminSession } from '@/auth/client-session'
import { getAdminClientEnv } from '@/env.client'
import { getAdminServerEnv } from '@/env.server'

const unauthorizedBizCodes: Set<BizCodeValue> = new Set([
  'AUTH.UNAUTHORIZED',
])

type SessionIdentity = Pick<StoredAdminSession['session'], 'userId' | 'sessionId'>
type RequestSession = SessionIdentity & { accessToken: string }
const requestSessions = new WeakMap<AxiosRequestConfig, RequestSession>()
const refreshPromises = new Map<string, Promise<void>>()

function requireCurrentSession(identity: SessionIdentity) {
  const storedSession = readClientSession()
  if (!storedSession || storedSession.session.userId !== identity.userId || storedSession.session.sessionId !== identity.sessionId) {
    throw new Error('管理员会话已变更，原请求不会重放。请在当前账户中重新操作。')
  }
  return storedSession
}

function resolveBaseURL(): string {
  if (typeof window !== 'undefined') {
    return getAdminClientEnv().NEXT_PUBLIC_API_BASE_URL
  }

  return getAdminServerEnv().API_BASE_URL
}

function shouldAttachAccessToken(headers: AxiosRequestConfig['headers']) {
  if (!headers || typeof headers !== 'object') {
    return true
  }

  return !Object.keys(headers).some((name) => name.toLowerCase() === 'authorization')
}

function createRequestConfig(url: string, config: AxiosRequestConfig = {}): AxiosRequestConfig {
  const isFormData = typeof FormData !== 'undefined' && config.data instanceof FormData
  const headers: RawAxiosRequestHeaders = {
    ...(isFormData ? {} : { 'content-type': 'application/json' }),
    ...(config.headers as RawAxiosRequestHeaders | undefined),
  }

  let identity: RequestSession | null = null
  if (typeof window !== 'undefined' && shouldAttachAccessToken(config.headers)) {
    const storedSession = readClientSession()

    if (storedSession) {
      headers.authorization = `Bearer ${storedSession.accessToken}`
      identity = { userId: storedSession.session.userId, sessionId: storedSession.session.sessionId, accessToken: storedSession.accessToken }
    }
  }

  const requestConfig: AxiosRequestConfig = {
    ...config,
    baseURL: config.baseURL ?? resolveBaseURL(),
    headers,
    validateStatus: () => true,
    url,
  }
  if (identity) requestSessions.set(requestConfig, identity)
  return requestConfig
}

function shouldTryRefresh(config: AxiosRequestConfig, payload: ApiResponse<unknown>) {
  if (typeof window === 'undefined' || !requestSessions.has(config)) {
    return false
  }

  if (config.url?.includes('/auth/admin/token/refresh')) {
    return false
  }

  return !payload.ok && unauthorizedBizCodes.has(payload.error.code)
}

function unwrapApiResponse<T>(config: AxiosRequestConfig, payload: ApiResponse<T>): T {
  if (payload.ok) {
    return payload.data
  }

  const error = new Error(payload.error.message) as Error & {
    status?: number
    code?: BizCodeValue
    shouldRefresh?: boolean
  }

  error.code = payload.error.code
  error.shouldRefresh = shouldTryRefresh(config, payload)

  throw error
}

async function refreshClientSession(identity: SessionIdentity) {
  const storedSession = requireCurrentSession(identity)

  const response = await axios.request<ApiResponse<AdminTokenRefreshResponse>>({
    baseURL: resolveBaseURL(),
    url: '/auth/admin/token/refresh',
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    data: {
      refreshToken: storedSession.refreshToken,
    },
    validateStatus: () => true,
  })

  const data = unwrapApiResponse<AdminTokenRefreshResponse>({
    url: '/auth/admin/token/refresh',
    method: 'POST',
  }, response.data)

  const latest = requireCurrentSession(identity)
  if (data.session.userId !== identity.userId || data.session.sessionId !== identity.sessionId) throw new Error('管理员登录续期返回了不匹配的会话。')
  if (latest.refreshToken !== storedSession.refreshToken) return
  saveClientRefreshSession(data)
}

async function ensureClientRefresh(identity: RequestSession) {
  const current = requireCurrentSession(identity)
  if (current.accessToken !== identity.accessToken) return
  const key = JSON.stringify([identity.userId, identity.sessionId])
  const existing = refreshPromises.get(key)
  if (existing) return existing
  const pending = refreshClientSession(identity).finally(() => {
    if (refreshPromises.get(key) === pending) refreshPromises.delete(key)
  })
  refreshPromises.set(key, pending)
  return pending
}

async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const identity = requestSessions.get(config)
  try {
    const response = await axios.request<ApiResponse<T>>(config)
    if (identity) requireCurrentSession(identity)
    return unwrapApiResponse(config, response.data)
  } catch (error) {
    const appError = error as Error & { shouldRefresh?: boolean }

    if (appError.shouldRefresh && identity) {
      try {
        await ensureClientRefresh(identity)
      } catch {
        const current = requireCurrentSession(identity)
        if (current.accessToken === identity.accessToken) {
          clearClientSession()
          throw new Error('Session refresh failed')
        }
      }
      const latest = requireCurrentSession(identity)
      const retryHeaders = { ...((config.headers ?? {}) as RawAxiosRequestHeaders) }
      delete retryHeaders.authorization
      delete retryHeaders.Authorization
      const retryConfig = createRequestConfig(config.url ?? '', { ...config, headers: retryHeaders })
      const retryResponse = await axios.request<ApiResponse<T>>(retryConfig)
      requireCurrentSession(identity)
      try { return unwrapApiResponse(retryConfig, retryResponse.data) }
      catch (retryError) {
        const retryAppError = retryError as Error & { shouldRefresh?: boolean }
        if (retryAppError.shouldRefresh) {
          if (requireCurrentSession(identity).accessToken !== latest.accessToken) throw new Error('Session credentials changed; retry the request')
          clearClientSession()
          throw new Error('Session refresh failed')
        }
        throw retryError
      }
    }

    if (error instanceof AxiosError) {
      throw new Error(error.message || 'Request failed')
    }

    throw error
  }
}

export const http = {
  get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    return request<T>(createRequestConfig(url, {
      ...config,
      method: 'GET',
    }))
  },
  async getRaw(url: string, config?: AxiosRequestConfig): Promise<Blob> {
    const requestConfig = createRequestConfig(url, {
      ...config,
      method: 'GET',
      responseType: 'blob',
      validateStatus: (status) => status >= 200 && status < 300,
    })
    const response = await axios.request<Blob>(requestConfig)
    const identity = requestSessions.get(requestConfig)
    if (identity) requireCurrentSession(identity)
    if (response.status < 200 || response.status >= 300) throw new Error(response.statusText || 'Request failed')
    return response.data
  },
  post<TResponse, TRequest = unknown>(url: string, data?: TRequest, config?: AxiosRequestConfig): Promise<TResponse> {
    return request<TResponse>(createRequestConfig(url, {
      ...config,
      method: 'POST',
      data,
    }))
  },
  patch<TResponse, TRequest = unknown>(url: string, data?: TRequest, config?: AxiosRequestConfig): Promise<TResponse> {
    return request<TResponse>(createRequestConfig(url, { ...config, method: 'PATCH', data }))
  },
}
