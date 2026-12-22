"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { UserProfileResponse, WebAuthSession } from '@repo/contracts'
import { readClientSession, sessionChangedEventName } from '@/auth/client-session'
import { getWebUserProfile } from '@/auth/api'
import { authEntryHref } from '@/lib/companion-entry'

type WebDashboardContextValue = {
  profile: UserProfileResponse
  session: WebAuthSession
  refreshProfile: () => Promise<void>
  applyProfile: (profile: UserProfileResponse) => void
}

const WebDashboardContext = createContext<WebDashboardContextValue | null>(null)

type WebDashboardGuardProps = {
  children: React.ReactNode
}

export function WebDashboardGuard({ children }: WebDashboardGuardProps) {
  const router = useRouter()
  const [context, setContext] = useState<WebDashboardContextValue | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [profileLoadFailed, setProfileLoadFailed] = useState(false)
  const currentUserIdRef = useRef<string | null>(null)
  const currentSessionIdRef = useRef<string | null>(null)
  const profileRequestRef = useRef(0)
  const mountedRef = useRef(false)

  const applyProfile = useCallback((profile: UserProfileResponse) => {
    if (!mountedRef.current || profile.id !== currentUserIdRef.current
      || readClientSession()?.session.userId !== profile.id) return
    // A mutation response is newer than a profile request that began before it.
    profileRequestRef.current += 1
    setContext((current) => current?.profile.id === profile.id ? { ...current, profile } : current)
  }, [])

  const loadProfile = useCallback(async function loadProfile(reportErrors = false) {
    if (!mountedRef.current) return
    const requestId = ++profileRequestRef.current
    const storedSession = readClientSession()
    const userId = storedSession?.session.userId ?? null
    const sessionId = storedSession?.session.sessionId ?? null
    const accountChanged = currentUserIdRef.current !== userId || currentSessionIdRef.current !== sessionId
    currentUserIdRef.current = userId
    currentSessionIdRef.current = sessionId
    setProfileLoadFailed(false)

    if (accountChanged) {
      setContext(null)
      setIsLoading(Boolean(storedSession))
    }

    if (!storedSession) {
      setContext(null)
      setIsLoading(false)
      router.replace(authEntryHref('/welcome',`${window.location.pathname}${window.location.search}${window.location.hash}`))
      return
    }

    const isCurrentRequest = () => mountedRef.current
      && profileRequestRef.current === requestId
      && readClientSession()?.session.userId === userId
      && readClientSession()?.session.sessionId === sessionId

    try {
      const nextProfile = await getWebUserProfile()
      if (!isCurrentRequest()) return
      const latestSession = readClientSession()
      if (!latestSession || nextProfile.id !== userId) return

      setContext({ profile: nextProfile, session: latestSession.session, refreshProfile: () => loadProfile(true), applyProfile })
    } catch (error) {
      if (isCurrentRequest()) {
        // The HTTP client clears only the exact credentials it confirmed invalid.
        // Session events handle that redirect; transient errors keep this page mounted.
        setProfileLoadFailed(true)
      }
      if (reportErrors) throw error
    } finally {
      // A previous request must not finish the new account's loading state.
      if (isCurrentRequest()) setIsLoading(false)
    }
  }, [router, applyProfile])

  useEffect(() => {
    mountedRef.current = true

    function handleSessionChanged() {
      const latestSession = readClientSession()
      if (latestSession && latestSession.session.userId === currentUserIdRef.current
        && latestSession.session.sessionId === currentSessionIdRef.current) {
        // Token renewal keeps active pages and their mutations mounted. Any
        // in-flight profile request will use the latest session when it finishes.
        setContext((current) => current?.profile.id === latestSession.session.userId
          ? { ...current, session: latestSession.session }
          : current)
        return
      }
      void loadProfile()
    }

    window.addEventListener(sessionChangedEventName, handleSessionChanged)
    void loadProfile()

    return () => {
      mountedRef.current = false
      profileRequestRef.current += 1
      window.removeEventListener(sessionChangedEventName, handleSessionChanged)
    }
  }, [loadProfile])

  if (isLoading || !context) {
    return <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-[#14151a] px-6 text-center text-sm text-[#aaa6b4]">
      {profileLoadFailed && !isLoading ? <>
        <p role="alert">暂时无法读取账户资料，请稍后重试。</p>
        <button type="button" onClick={() => { void loadProfile() }} className="rounded-full border border-[#30313c] bg-[#252630] px-5 py-2 text-xs text-[#e4b8cd] outline-offset-4 hover:bg-[#2a2b35]">重新加载</button>
      </> : <p role="status">正在打开你的陪伴空间…</p>}
    </div>
  }

  return <WebDashboardContext.Provider value={context}>{children}</WebDashboardContext.Provider>
}

export function useWebDashboardContext() {
  const context = useContext(WebDashboardContext)

  if (!context) {
    throw new Error('useWebDashboardContext must be used within WebDashboardGuard.')
  }

  return context
}
