import { readClientSession } from "@/auth/client-session"

export const billingChangedEvent = "companion:billing-changed"
export const billingStorageKey = "companion:billing-refresh"

// Only an account identifier and a nonce are broadcast; balances always come from the API.
export function notifyBillingChanged() {
  if (typeof window === "undefined") return
  const userId = readClientSession()?.session.userId
  if (!userId) return
  window.dispatchEvent(new CustomEvent(billingChangedEvent, { detail: { userId } }))
  try { localStorage.setItem(billingStorageKey, JSON.stringify({ userId, nonce: crypto.randomUUID() })) } catch { /* Same-tab refresh still works without storage. */ }
}
