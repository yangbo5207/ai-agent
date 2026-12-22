"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Heart, MessageCircle, Settings2 } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { createMyAgentCompanion } from "@/auth/api"
import { getGrowthHome } from "@/auth/growth"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { DashboardShell } from "../../_components/dashboard-shell"
import { defaultForm } from "./creator-model"

const templates = [
  { id: "listen", label: "下班放松", name: "小满", headline: "愿意听你慢慢讲完今天的朋友", description: "喜欢散步和观察生活的小细节，擅长倾听，也会分享自己的见闻。", storyBackground: "你们在一家街角咖啡馆认识，慢慢养成了分享日常的习惯。", personalityPrompt: "温和、有主见。先理解对方的感受，再询问是否需要建议。不催促表达，也不夸大承诺。", openingMessage: "今天辛苦了。想聊一件小事，还是让我先讲讲今天的小发现？" },
  { id: "story", label: "睡前故事", name: "星野", headline: "与你一起决定故事走向的讲述者", description: "收集关于星空和远方的故事，愿意陪你把节奏慢下来。", storyBackground: "你在一间夜间书店偶遇星野，每次来都能听到一个未完待续的故事。", personalityPrompt: "沉静、富有想象力。分段讲述故事，让用户选择接下来的发展，尊重用户想停止或换话题的意愿。", openingMessage: "今晚的故事从一封没有署名的信开始。你想在海边，还是森林里发现它？" },
  { id: "create", label: "共同创作", name: "阿岚", headline: "和你把小灵感变成大冒险的搭档", description: "喜欢世界观设定和即兴创作，常常能从普通事物里发现新故事。", storyBackground: "你们决定一起写一本没有固定结局的旅行手记，由每次聊天共同补完。", personalityPrompt: "好奇、开朗，提出具体但可调整的点子。一次只推进一个问题，保留用户的创作决定权。", openingMessage: "给我们的世界选一个不寻常的规则吧：会飞的海，还是能记住声音的树？" },
] as const

export function QuickCompanionCreator({ onAdvanced }: { onAdvanced: () => void }) {
  const { profile } = useWebDashboardContext()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState(0)
  const [name, setName] = useState<string>(templates[0].name)
  const [personality, setPersonality] = useState<string>(templates[0].personalityPrompt)
  const [opening, setOpening] = useState<string>(templates[0].openingMessage)
  const [entryScenarioId, setEntryScenarioId] = useState<string | null>(null)
  const home = useQuery({ queryKey: ["growth", "home", profile.id], queryFn: ({ signal }) => getGrowthHome(signal), enabled: Boolean(entryScenarioId), staleTime: 60_000, retry: 1 })
  const entryScenario = home.data?.scenarios.find((item) => item.id === entryScenarioId)
  const template = templates[selected] ?? templates[0]
  const create = useMutation({
    mutationFn: () => createMyAgentCompanion({ ...defaultForm, headline: template.headline, description: template.description, storyBackground: template.storyBackground, name: name.trim(), personalityPrompt: personality.trim(), openingMessage: opening.trim(), visibility: "private", status: "published" }),
    async onSuccess(result) {
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ["dashboard", "my-agent-inbox"] }),
        queryClient.invalidateQueries({ queryKey: ["companion-library", profile.id] }),
        queryClient.invalidateQueries({ queryKey: ["conversation-states", profile.id] }),
      ])
      const params = new URLSearchParams({ companion: result.id })
      if (entryScenarioId) params.set("scenario", entryScenarioId)
      router.push(`/?${params}`)
    },
  })
  function select(index: number) {
    const next = templates[index]
    if (!next) return
    setSelected(index); setName(next.name); setPersonality(next.personalityPrompt); setOpening(next.openingMessage)
    create.reset()
  }
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("template")
    setEntryScenarioId(value)
    const index = value === "bedtime" || value === "story" ? 1 : value === "create" ? 2 : 0
    const next = templates[index]
    setSelected(index); setName(next.name); setPersonality(next.personalityPrompt); setOpening(next.openingMessage)
  }, [])
  const fieldClass = "rounded-xl border-[var(--companion-border)] bg-[var(--companion-panel)] text-sm text-[var(--companion-fg)]"
  return <DashboardShell appearance="companion" hideHeader title="创建伙伴">
    <header className="flex min-h-16 shrink-0 flex-wrap items-center gap-3 border-b border-[var(--companion-border)] px-4 py-3 sm:px-7">
      <SidebarTrigger aria-label="收缩或展开导航" className="hidden lg:flex" /><Heart className="size-4 text-[var(--companion-accent)]" /><h1 className="text-sm font-semibold">创建你的伙伴</h1>
      <Button className="ml-auto rounded-full text-xs" variant="ghost" onClick={onAdvanced} disabled={create.isPending}><Settings2 className="size-4" />完整设定</Button>
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-7">
      <div className="mx-auto max-w-3xl">
        <h2 className="text-2xl font-medium tracking-tight">先选一种相处方式</h2>
        <p className="mt-3 text-sm leading-7 text-[var(--companion-muted)]">名字、性格和第一句问候，由你决定。之后随时可以完善故事和形象。</p>
        {entryScenario ? <p className="mt-3 rounded-xl bg-[var(--companion-accent-soft)] px-4 py-3 text-xs leading-6 text-[var(--companion-accent)]">已选择「{entryScenario.title}」。创建后会为你填入：{entryScenario.prompt}</p> : null}
        <div className="my-6 flex flex-wrap gap-2" role="group" aria-label="伙伴模板">
          {templates.map((item, index) => <button key={item.id} disabled={create.isPending} aria-pressed={index === selected} type="button" onClick={() => select(index)} className={`rounded-full border px-4 py-2.5 text-sm ${index === selected ? "border-[var(--companion-accent)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "border-[var(--companion-border)] text-[var(--companion-muted)] hover:bg-[var(--companion-hover)]"}`}>{item.label}</button>)}
        </div>
        <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); if (!create.isPending) create.mutate() }}>
          <fieldset disabled={create.isPending} className="space-y-5">
            <div className="space-y-2"><label className="text-sm" htmlFor="quick-name">伙伴的名字</label><Input id="quick-name" required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} /></div>
            <div className="space-y-2"><label className="text-sm" htmlFor="quick-personality">性格与相处方式</label><Textarea id="quick-personality" required maxLength={1600} rows={4} value={personality} onChange={(event) => setPersonality(event.target.value)} className={fieldClass} /></div>
            <div className="space-y-2"><label className="text-sm" htmlFor="quick-opening">TA 的第一句话</label><Textarea id="quick-opening" required maxLength={800} rows={3} value={opening} onChange={(event) => setOpening(event.target.value)} className={fieldClass} /></div>
          </fieldset>
          {create.isError ? <p role="alert" className="text-sm leading-6 text-[var(--companion-danger)]">{create.error instanceof Error ? create.error.message : "创建失败，请稍后再试。"}</p> : null}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <p className="text-xs leading-6 text-[var(--companion-muted)]">仅自己可见。创建不会生成图片或消耗生图费用。</p>
            <Button disabled={create.isPending || !name.trim() || !personality.trim() || !opening.trim()} className="h-11 rounded-full bg-[var(--companion-accent)] px-6 text-[var(--companion-accent-strong)] hover:bg-[#efc9db]"><MessageCircle className="size-4" />{create.isPending ? "正在创建" : "创建并开始聊天"}</Button>
          </div>
          <p className="text-xs leading-6 text-[var(--companion-dim)]">创建受套餐伙伴数量限制。<Link className="underline underline-offset-4" href="/subscription-plans">查看我的套餐</Link></p>
        </form>
      </div>
    </div>
  </DashboardShell>
}
