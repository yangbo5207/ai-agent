"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, ArrowRight, Check, ChevronDown, Heart, LoaderCircle, LockKeyhole, MessageCircle, RefreshCw, Sparkles, Users, X } from "lucide-react"
import { getDiscoverAgent } from "@/auth/discover"
import { Button } from "@/components/ui/button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { DiscoverGreeting } from "./discover-greeting"
import { DiscoverPortrait } from "./discover-portrait"
import { useDiscoverActions } from "./use-discover-actions"
import { ShareCardButton } from "@/components/share-card-button"
import { getDiscoverImageUrl } from "@/lib/avatar-url"
import { useAuthenticatedImage } from "@/lib/use-authenticated-image"

function discoverReturnPath(value: string | null) {
  if (!value) return "/discover"
  return value === "/discover" || value.startsWith("/discover?") ? value : "/discover"
}

function DetailNavigation({ returnTo }: { returnTo: string }) {
  return (
    <nav aria-label="伙伴详情导航" className="shrink-0 border-b border-[var(--companion-border)] px-4 py-3 sm:px-8">
      <Link href={returnTo} className={cn(styles.textLink, "inline-flex min-h-9 items-center gap-2 rounded-lg text-sm outline-offset-4 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--companion-accent)]")}>
        <ArrowLeft aria-hidden="true" className="size-4" />返回发现
      </Link>
    </nav>
  )
}

export function DiscoverDetailLoading() {
  return (
    <div role="status" className="flex min-h-64 flex-1 items-center justify-center gap-3 px-6 text-sm text-[var(--companion-muted)]">
      <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />正在认识这位伙伴…
    </div>
  )
}

function DetailUnavailable({ title, description, returnTo, onRetry, retrying = false }: {
  title: string
  description: string
  returnTo: string
  onRetry?: () => void
  retrying?: boolean
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DetailNavigation returnTo={returnTo} />
      <div className="flex flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-6 py-12 text-center">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] text-[var(--companion-accent)]"><Sparkles aria-hidden="true" className="size-6 stroke-[1.5]" /></span>
        <div className="max-w-sm space-y-2"><h1 className="text-lg font-medium text-[var(--companion-fg)]">{title}</h1><p className="break-words text-sm leading-7 text-[var(--companion-muted)]">{description}</p></div>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          {onRetry ? <Button type="button" variant="outline" className="h-10 rounded-xl px-4" disabled={retrying} onClick={onRetry}><RefreshCw aria-hidden="true" className={cn("size-4", retrying && "animate-spin motion-reduce:animate-none")} />重新加载</Button> : null}
          <Button asChild className={cn(styles.primaryLink, "h-10 rounded-xl px-4")}><Link href={returnTo}>继续发现<ArrowRight aria-hidden="true" className="size-4" /></Link></Button>
        </div>
      </div>
    </div>
  )
}

function DiscoverDetailSession({ userId, agentId, returnTo }: { userId: string; agentId: string; returnTo: string }) {
  const actions = useDiscoverActions()
  const query = useQuery({
    queryKey: ["discover", "detail", userId, agentId],
    queryFn: ({ signal }) => getDiscoverAgent(agentId, signal),
    enabled: Boolean(agentId),
    staleTime: 30_000,
    retry: false,
  })
  const shareImage = useAuthenticatedImage(query.data ? getDiscoverImageUrl(query.data.id, query.data.imageKey) : null)

  if (!agentId) return <DetailUnavailable title="还没有选择伙伴" description="返回发现页，找到一位你想进一步了解的伙伴。" returnTo={returnTo} />
  if (query.isPending) return <div className="flex min-h-0 flex-1 flex-col"><DetailNavigation returnTo={returnTo} /><DiscoverDetailLoading /></div>
  if (query.isError) {
    const unavailable = (query.error as Error & { status?: number }).status === 404
    return <DetailUnavailable title={unavailable ? "这位伙伴暂时无法查看" : "伙伴资料加载失败"} description={unavailable ? "TA 可能已被删除或设为私密。你已经加入的伙伴和聊天记录仍保留在首页。" : query.error.message || "连接暂时中断，请稍后重试。"} returnTo={returnTo} onRetry={() => { void query.refetch() }} retrying={query.isFetching} />
  }

  const agent = query.data
  const busy = Boolean(actions.pendingFavoriteId || actions.startingId)
  const hasCompanion = Boolean(agent.ownedAgentId)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DetailNavigation returnTo={returnTo} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <article className="mx-auto grid w-full max-w-6xl gap-7 px-4 py-6 sm:gap-10 sm:px-8 sm:py-9 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12">
          <aside aria-label="伙伴形象" className="min-w-0 lg:self-start">
            <div className="relative mx-auto w-full max-w-sm overflow-hidden rounded-[24px] border border-[var(--companion-border)] lg:max-w-none">
              <DiscoverPortrait agentId={agent.id} imageKey={agent.imageKey} name={agent.name} className="aspect-[3/4] w-full sm:aspect-[4/5] lg:aspect-[3/4]" />
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-linear-to-t from-black/30 to-transparent" />
              {hasCompanion ? <span className="absolute bottom-4 left-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/45 px-3 py-1.5 text-xs text-white backdrop-blur-sm"><Check aria-hidden="true" className="size-3.5" />{agent.isOwn ? "由你创建" : "已加入你的伙伴"}</span> : null}
            </div>
          </aside>

          <div className="min-w-0 space-y-8 lg:py-2">
            <header className="space-y-5">
              <div className="space-y-3">
                <p className="text-[11px] font-medium tracking-[0.18em] text-[var(--companion-accent)]">MEET YOUR COMPANION</p>
                <h1 className="break-words text-3xl font-semibold leading-tight tracking-tight text-[var(--companion-fg)] [overflow-wrap:anywhere] sm:text-4xl">{agent.name}</h1>
                {agent.headline.trim() ? <p className="whitespace-pre-wrap break-words text-base leading-8 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{agent.headline}</p> : null}
                <p className="break-words text-xs leading-6 text-[var(--companion-dim)] [overflow-wrap:anywhere]">由 <span className="text-[var(--companion-muted)]">{agent.isOwn ? "你" : agent.creatorName}</span> 创建</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--companion-muted)]">
                <span className="inline-flex items-center gap-1.5"><Heart aria-hidden="true" className="size-3.5" />{agent.favoriteCount.toLocaleString("zh-CN")} 人收藏</span>
                <span className="inline-flex items-center gap-1.5"><Users aria-hidden="true" className="size-3.5" />{agent.adoptionCount.toLocaleString("zh-CN")} 人加入</span>
              </div>
            </header>

            {agent.description.trim() ? <section aria-labelledby="discover-description-title" className="space-y-3 border-t border-[var(--companion-border)] pt-6"><h2 id="discover-description-title" className="text-sm font-medium text-[var(--companion-fg)]">关于 TA</h2><p className="whitespace-pre-wrap break-words text-sm leading-7 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{agent.description}</p></section> : null}

            {agent.openingMessage.trim() ? <DiscoverGreeting name={agent.name} openingMessage={agent.openingMessage} /> : null}
            <ShareCardButton target={{ kind: "companion", companionId: agent.id, title: agent.name, introduction: agent.headline.slice(0, 600) }} image={shareImage ?? undefined} className="inline-flex items-center gap-2 rounded-full border border-[var(--companion-border)] px-4 py-2.5 text-xs text-[var(--companion-accent)] hover:bg-[var(--companion-hover)]" />

            {agent.storyBackground.trim() ? <details className="group border-t border-[var(--companion-border)] pt-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded text-sm font-medium text-[var(--companion-fg)] outline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--companion-accent)] [&::-webkit-details-marker]:hidden">了解 TA 的故事<ChevronDown aria-hidden="true" className="size-4 text-[var(--companion-dim)] transition-transform group-open:rotate-180 motion-reduce:transition-none" /></summary><p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{agent.storyBackground}</p></details> : null}

            <div className="flex items-start gap-3 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] px-4 py-4 text-xs leading-6 text-[var(--companion-dim)]">
              <LockKeyhole aria-hidden="true" className="mt-1 size-4 shrink-0 text-[var(--companion-accent)]" />
              <p>{agent.isOwn ? "这是你创建的伙伴，开始聊天后可在首页继续对话。" : "首次开始聊天，会将 TA 添加为你的专属伙伴副本。对话只属于你，创作者不会看到聊天记录。"}<span className="mt-1 block">收藏用于方便再次找到 TA，取消收藏不会移除已加入的伙伴。</span></p>
            </div>
          </div>
        </article>
      </div>

      <footer className="shrink-0 border-t border-[var(--companion-border)] bg-[var(--companion-panel)] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-8">
        <div className="mx-auto w-full max-w-6xl space-y-3">
          {actions.error ? <div role="alert" className="flex items-start gap-3 rounded-xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] px-4 py-3 text-xs leading-6 text-[var(--companion-danger)]"><p className="min-w-0 flex-1 break-words">{actions.error}</p><button type="button" aria-label="关闭错误提示" className="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-[var(--companion-accent)]" onClick={actions.clearError}><X aria-hidden="true" className="size-3.5" /></button></div> : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="hidden min-w-0 flex-1 pr-3 sm:block"><p className="truncate text-sm font-medium text-[var(--companion-fg)]">{agent.name}</p><p className="mt-1 text-xs text-[var(--companion-dim)]">{hasCompanion ? "你的伙伴在等你，继续上次的话题吧。" : "从第一句话，开始你们的故事。"}</p></div>
            <div className="flex w-full items-center gap-3 sm:w-auto">
              <Button type="button" variant="outline" className={cn("h-11 rounded-xl px-4", agent.isFavorite && "border-[var(--companion-accent)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]")} aria-pressed={agent.isFavorite} disabled={busy} onClick={() => actions.toggleFavorite(agent)}>
                {actions.pendingFavoriteId ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> : <Heart aria-hidden="true" className={cn("size-4", agent.isFavorite && "fill-current")} />}{agent.isFavorite ? "已收藏" : "收藏"}
              </Button>
              <Button type="button" className="h-11 flex-1 rounded-xl px-5 sm:flex-none sm:px-7" disabled={busy} onClick={() => actions.startChat(agent)}>
                {actions.startingId ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> : <MessageCircle aria-hidden="true" className="size-4" />}{actions.startingId ? "正在准备聊天…" : hasCompanion ? "继续聊天" : "添加并开始聊天"}
              </Button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}

export function DiscoverDetail() {
  const searchParams = useSearchParams()
  const { profile } = useWebDashboardContext()
  const agentId = searchParams.get("agentId")?.trim() ?? ""
  const returnTo = discoverReturnPath(searchParams.get("returnTo"))
  return <DiscoverDetailSession key={`${profile.id}:${agentId}`} userId={profile.id} agentId={agentId} returnTo={returnTo} />
}
