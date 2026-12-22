"use client"

import {
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { readClientSession, sessionChangedEventName } from '@/auth/client-session'
import { billingChangedEvent, billingStorageKey } from '@/components/billing/billing-events'

function subscribeToSession(onChange: () => void) {
  window.addEventListener(sessionChangedEventName, onChange)
  return () => window.removeEventListener(sessionChangedEventName, onChange)
}

function getSessionOwner() {
  try { return readClientSession()?.session.userId ?? null } catch { return null }
}

// QueryClient 必须放在 client provider 中创建，避免服务端组件环境下共享同一个运行时实例。
export function QueryProvider({ children }: { children: React.ReactNode }) {
  const userId = useSyncExternalStore(subscribeToSession, getSessionOwner, () => null)
  // A separate client also isolates late callbacks from the previous account's
  // in-flight requests. Refreshing tokens for the same user keeps its cache.
  return <AccountQueryProvider key={userId ?? 'anonymous'}>{children}</AccountQueryProvider>
}

function AccountQueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            staleTime: 30_000,
          },
        },
      }),
  )

  useEffect(() => {
    const refresh = (userId: unknown) => {
      if (typeof userId === 'string' && userId === readClientSession()?.session.userId) {
        void queryClient.invalidateQueries({ queryKey: ['credits', userId] })
        void queryClient.invalidateQueries({ queryKey: ['subscription-overview', userId] })
      }
    }
    const onChange = (event: Event) => refresh((event as CustomEvent<{ userId: string }>).detail?.userId)
    const onStorage = (event: StorageEvent) => {
      if (event.key !== billingStorageKey || !event.newValue) return
      try { refresh(JSON.parse(event.newValue).userId) } catch { /* Ignore unrelated or malformed storage data. */ }
    }
    window.addEventListener(billingChangedEvent, onChange)
    window.addEventListener('storage', onStorage)
    return () => { window.removeEventListener(billingChangedEvent, onChange); window.removeEventListener('storage', onStorage) }
  }, [queryClient])

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  )
}
