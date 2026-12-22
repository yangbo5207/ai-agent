"use client"

import { ThreadPrimitive, useAuiState } from "@assistant-ui/react"
import { useQuery } from "@tanstack/react-query"
import { getGrowthHome } from "@/auth/growth"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { trackGrowthEvent } from "@/lib/growth-events"

export function ImageInspiration() {
  const { profile } = useWebDashboardContext()
  const running = useAuiState((state) => state.thread.isRunning)
  const home = useQuery({ queryKey: ["growth", "home", profile.id], queryFn: ({ signal }) => getGrowthHome(signal), staleTime: 60_000, retry: 1 })
  const templates = home.data?.imageTemplates ?? []
  if (!templates.length) return null
  return <section aria-label="创作灵感" className="mb-4">
    <div className="flex flex-wrap gap-2">{templates.map((template) => <ThreadPrimitive.Suggestion key={template.id} prompt={template.prompt} send={false} clearComposer disabled={running} onClick={() => trackGrowthEvent("image_template_open", { targetId: template.id })} className="rounded-xs border border-neutral-200 px-3 py-2 text-xs text-neutral-600 hover:border-neutral-400 hover:bg-neutral-50 disabled:opacity-40">{template.title}</ThreadPrimitive.Suggestion>)}</div>
    <p className="mt-2 text-[11px] leading-5 text-neutral-500">选择灵感后可继续修改，发送才开始生成。故事配图暂不保证固定角色形象。</p>
  </section>
}
