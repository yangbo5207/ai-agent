import type { UIMessage } from "@ai-sdk/react"
import { TextStreamChatTransport } from "ai"
import type { MyAgentInboxItem } from "@repo/contracts"
import { readClientSession } from "@/auth/client-session"
import { readLocalLlmConfigStore } from "@/auth/local-llm-config"
import { getWebClientEnv } from "@/env.client"
import { createProgressiveTextStream } from "./inbox-text-stream"

export function createInboxTransport(conversation: MyAgentInboxItem, conversationId: string, onBillingOperation?: (operationId: string) => void) {
  return new TextStreamChatTransport<UIMessage>({
    api: `${getWebClientEnv().NEXT_PUBLIC_API_BASE_URL}/rpc/chat/inbox`,
    async fetch(input, init) {
      const response = await fetch(input, init)
      const operationId = response.headers.get("X-Billing-Operation-Id")
      if (operationId) onBillingOperation?.(operationId)
      if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("text/plain") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return response
      return new Response(createProgressiveTextStream(response.body, init?.signal ?? undefined), {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      })
    },
    prepareSendMessagesRequest({ api, messages }) {
      const session = readClientSession()
      const store = readLocalLlmConfigStore()
      const selected = store.items.find((item) => item.enabled && item.id === store.selectedConfigId)
      return {
        api,
        headers: { ...(session ? { authorization: `Bearer ${session.accessToken}` } : {}), 'Idempotency-Key': crypto.randomUUID() },
        body: {
          conversationId,
          conversation,
          messages: messages.slice(-20),
          ...(selected ? { llmConfig: {
            providerName: selected.providerName,
            baseURL: selected.baseURL,
            model: selected.model,
            apiKey: selected.apiKey,
            wireApi: selected.wireApi,
            ...(selected.reasoningEffort ? { reasoningEffort: selected.reasoningEffort } : {}),
          } } : {}),
        },
      }
    },
  })
}
