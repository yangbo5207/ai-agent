"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { getMyAgentInbox } from "@/auth/api"
import { startDiscoverChat } from "@/auth/discover"
import { startCompanionChat } from "@/auth/companion-library"
import { getConversationStates } from "@/auth/conversation-workspace"
import { getGrowthHome } from "@/auth/growth"
import { readClientSession } from "@/auth/client-session"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { Button } from "@/components/ui/button"
import { saveInboxSelection } from "./inbox-selection"
import { seedConversationDraft } from "./conversation-continuity"

export function InboxEntry({ agentId, companionId, scenarioId }: { agentId?: string; companionId?: string; scenarioId?: string }) {
  const { profile } = useWebDashboardContext()
  return <InboxEntrySession key={`${profile.id}:${agentId}:${companionId}:${scenarioId}`} userId={profile.id} agentId={agentId} companionId={companionId} scenarioId={scenarioId} />
}

function InboxEntrySession({ userId, agentId, companionId, scenarioId }: { userId: string; agentId?: string; companionId?: string; scenarioId?: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const pending = useRef<Promise<string> | null>(null)
  const alive = useRef(true)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState("")
  useEffect(() => {
    alive.current = true
    let active = true
    const requireCurrentEntry = () => {
      if (!alive.current || readClientSession()?.session.userId !== userId) throw new Error("登录状态或选中的伙伴已变化。")
    }
    if (!pending.current) pending.current = (async () => {
      const catalog = scenarioId ? await getGrowthHome() : null
      requireCurrentEntry()
      const scenario = catalog?.scenarios.find((item) => item.id === scenarioId)
      const sourceId = agentId || scenario?.agentId || catalog?.companions[0]?.id
      if (!companionId && !sourceId && scenario) return `/create-agent-companion?template=${encodeURIComponent(scenario.id)}`
      if (!companionId && !sourceId) throw new Error("这个场景暂时不可用。可以先创建自己的伙伴，或从发现页选择。")
      const response = companionId ? await startCompanionChat(companionId) : await startDiscoverChat(sourceId!)
      requireCurrentEntry()
      const id = response.agentId
      if (scenario?.prompt) {
        const draft = seedConversationDraft(userId, id, scenario.prompt)
        queryClient.setQueryData(["conversation-draft", userId, "agent", id], draft)
      }
      saveInboxSelection(userId, { conversationId: `agent:${id}`, filter: "all", archived: false })
      await Promise.all([
        queryClient.fetchQuery({ queryKey: ["dashboard", "my-agent-inbox"], queryFn: getMyAgentInbox, staleTime: 0 }),
        queryClient.fetchQuery({ queryKey: ["conversation-states", userId], queryFn: ({ signal }) => getConversationStates(signal), staleTime: 0 }),
      ])
      requireCurrentEntry()
      void queryClient.invalidateQueries({ queryKey: ["companion-library", userId] })
      return "/"
    })()
    pending.current.then((destination) => { if (active) router.replace(destination) }, (cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "暂时无法打开这段对话，请重试。")
    })
    return () => { active = false; alive.current = false }
  }, [agentId, companionId, scenarioId, userId, queryClient, router, attempt])
  return <div className="flex flex-1 items-center justify-center p-6">
    <div className="max-w-md text-center">
      <h1 className="text-xl font-medium">{error ? "还差一步就能开始" : "正在准备你们的相遇"}</h1>
      <p role={error ? "alert" : "status"} className="mt-3 text-sm leading-7 text-[var(--companion-muted)]">{error || "保留你选的伙伴与话题。第一句话会放进输入框，由你来发送。"}</p>
      {error ? <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button onClick={() => { pending.current = null; setError(""); setAttempt((value) => value + 1) }}>重试</Button>
        <Button asChild variant="outline"><Link href="/discover">发现伙伴</Link></Button>
        <Button asChild variant="outline"><Link href="/create-agent-companion">快捷创建</Link></Button>
        <Button asChild variant="ghost"><Link href="/subscription-plans">查看套餐</Link></Button>
      </div> : <div className="mx-auto mt-6 h-2 w-32 rounded-full bg-[var(--companion-panel)]" aria-hidden="true" />}
    </div>
  </div>
}
