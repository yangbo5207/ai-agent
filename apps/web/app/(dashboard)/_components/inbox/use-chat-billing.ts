"use client"

import { useEffect, useState } from "react"
import { localLlmConfigChangedEventName, readEnabledLocalLlmConfig } from "@/auth/local-llm-config"
import { useBillingAction } from "@/components/billing/use-billing-action"

export function useChatBilling(scene: "single_chat" | "group_chat", pending: boolean) {
  const [credentialSource, setCredentialSource] = useState<"platform" | "byok">("platform")
  const [selectionReady, setSelectionReady] = useState(false)
  useEffect(() => {
    const reload = () => { setCredentialSource(readEnabledLocalLlmConfig() ? "byok" : "platform"); setSelectionReady(true) }
    reload()
    window.addEventListener(localLlmConfigChangedEventName, reload)
    window.addEventListener("storage", reload)
    return () => {
      window.removeEventListener(localLlmConfigChangedEventName, reload)
      window.removeEventListener("storage", reload)
    }
  }, [])
  const billing = useBillingAction({ scene, credentialSource, pending })
  return { ...billing, loading: !selectionReady || billing.loading }
}

export type ChatBillingState = ReturnType<typeof useChatBilling>
