"use client"

import { GrowthAttributionSchema, type GrowthAttribution, type GrowthEventRequest } from '@repo/contracts'
import { readClientSession } from '@/auth/client-session'
import { http } from '@/lib/http'

const storageKey = 'companion:growth-attribution:v1'
let current: GrowthAttribution | undefined
const sent = new Set<string>()
const cleanTag = (value: string | null) => (value ?? '').replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 80)

export function captureGrowthAttribution(): GrowthAttribution {
  if (current) return current
  if (typeof window !== 'undefined') {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
      const parsed = GrowthAttributionSchema.safeParse(stored?.attribution)
      if (parsed.success && typeof stored.expiresAtMs === 'number' && stored.expiresAtMs > Date.now()) {
        current = parsed.data
        return current
      }
    } catch { /* Measurement is optional and must not block entry. */ }
  }
  const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
  current = {
    anonymousId: crypto.randomUUID(), source: cleanTag(params.get('utm_source')) || 'direct',
    medium: cleanTag(params.get('utm_medium')), campaign: cleanTag(params.get('utm_campaign')), referral: cleanTag(params.get('ref')),
  }
  try { localStorage.setItem(storageKey, JSON.stringify({ attribution: current, expiresAtMs: Date.now() + 30 * 86_400_000 })) } catch { /* Memory fallback handles restricted storage. */ }
  return current
}

export const readGrowthAttribution = captureGrowthAttribution

export function trackGrowthEvent(name: GrowthEventRequest['name'], details: { targetId?: string } = {}) {
  if (typeof window === 'undefined') return
  const attribution = captureGrowthAttribution()
  const key = `${readClientSession()?.session.userId ?? attribution.anonymousId}:${name}:${details.targetId ?? ''}`
  if (sent.has(key)) return
  sent.add(key)
  const payload: GrowthEventRequest = { eventId: crypto.randomUUID(), name, attribution, ...details }
  const authenticated = Boolean(readClientSession())
  void http.post(authenticated ? '/rpc/growth/events' : '/public/growth/events', payload, authenticated ? undefined : { headers: { authorization: '' } }).catch(() => {
    sent.delete(key)
  })
}
