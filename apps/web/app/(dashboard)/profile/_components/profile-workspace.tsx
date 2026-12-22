"use client"

import { useRef, useState } from "react"
import { Check, ChevronRight, CircleAlert, Heart, LockKeyhole, PlugZap, RefreshCw, UserRound, Wallet, X } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { Button } from "@/components/ui/button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import { DashboardShell } from "../../_components/dashboard-shell"
import { ProfileAccount } from "./profile-account"
import { ProfileConnections } from "./profile-connections"
import { ProfileLeaveGuard } from "./profile-leave-guard"
import { ProfilePersonal, ProfilePortrait } from "./profile-personal"
import { useProfileEditor } from "./use-profile-editor"
import { SubscriptionAccount } from "@/components/billing/subscription-account"

const sections = [
  { id: "personal", label: "个人资料", description: "头像与显示名称", icon: UserRound },
  { id: "subscription", label: "套餐额度", description: "有效期、权益与余额", icon: Wallet },
  { id: "connections", label: "模型连接", description: "选择聊天使用的模型", icon: PlugZap },
  { id: "account", label: "账户与隐私", description: "账户信息与数据说明", icon: LockKeyhole },
] as const
type Section = typeof sections[number]["id"]

export function ProfileWorkspace() {
  const { profile } = useWebDashboardContext()
  return <ProfileSession key={profile.id} />
}

function ProfileSession() {
  const { profile } = useWebDashboardContext()
  const editor = useProfileEditor()
  const [section, setSection] = useState<Section>("personal")
  const scrollArea = useRef<HTMLDivElement | null>(null)
  const connectionControl = useRef<HTMLButtonElement | null>(null)
  const unsaved = editor.dirtyName || editor.dirtyAvatar

  function selectSection(next: Section) {
    setSection(next)
    scrollArea.current?.scrollTo({ top: 0, behavior: "instant" })
  }

  return (
    <ProfileLeaveGuard dirty={unsaved} busy={editor.busy}>
    <DashboardShell appearance="companion" hideHeader title="个人中心">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--companion-border)] px-4 sm:px-7">
        <SidebarTrigger aria-label="收缩或展开导航" className="hidden size-8 rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] lg:flex" />
        <UserRound aria-hidden="true" className="size-4 text-[var(--companion-accent)]" /><h1 className="text-sm font-semibold tracking-wide">个人中心</h1>
        {unsaved ? <span className="ml-auto hidden items-center gap-1.5 text-[11px] text-[var(--companion-accent)] sm:inline-flex"><span className="size-1.5 rounded-full bg-current" />资料有未保存修改</span> : null}
        <Button type="button" variant="ghost" disabled={editor.busy} onClick={() => { void editor.refresh() }} className={cn("h-9 rounded-full px-3 text-xs text-[var(--companion-muted)]", unsaved ? "ml-auto sm:ml-1" : "ml-auto")}><RefreshCw aria-hidden="true" className={cn("size-3.5", editor.operation === "refresh" && "animate-spin")} />{editor.operation === "refresh" ? "刷新中…" : "刷新资料"}</Button>
      </header>
      <div ref={scrollArea} className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
          <div className="mb-7 sm:mb-9">
            <p className="flex items-center gap-2 text-[10px] tracking-[0.18em] text-[var(--companion-accent)]"><Heart aria-hidden="true" className="size-3.5" />关于你，也关于这份陪伴</p>
            <h2 className="mt-3 text-2xl font-medium tracking-tight sm:text-3xl">让这里，多一点你的样子</h2>
            <p className="mt-3 text-xs leading-7 text-[var(--companion-muted)] sm:text-sm">安放自己的模样，选择熟悉的连接，安心继续每一段对话。</p>
          </div>
          <div className="grid items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
            <aside className="min-w-0 lg:sticky lg:top-7">
              <div className="mb-5 hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 lg:block">
                <ProfilePortrait imageUrl={editor.imageUrl} name={profile.name} className="mb-4 size-14 text-xl" />
                <p className="break-words text-sm font-medium [overflow-wrap:anywhere]">{profile.name}</p>
                <p className="mt-1.5 break-all text-[11px] leading-5 text-[var(--companion-dim)]">{profile.email}</p>
                <p className="mt-4 border-t border-[var(--companion-border)] pt-3 text-[11px] text-[var(--companion-muted)]">你的陪伴空间</p>
              </div>
              <nav aria-label="个人中心设置分区" className="flex gap-1 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1.5 lg:flex-col lg:border-0 lg:bg-transparent lg:p-0">
                {sections.map((item) => {
                  const active = section === item.id
                  return <button key={item.id} ref={item.id === "connections" ? connectionControl : undefined} type="button" aria-pressed={active} aria-controls={`profile-panel-${item.id}`} onClick={() => selectSection(item.id)} className={cn("relative flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-2 py-3 text-xs outline-offset-2 transition-colors lg:justify-start lg:gap-3 lg:px-4 lg:py-3.5", active ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)]")}>
                    <item.icon aria-hidden="true" className="hidden size-4 shrink-0 min-[400px]:block" />
                    <span className="min-w-0 text-left"><span className="flex items-center gap-1.5 whitespace-nowrap font-medium">{item.label}{item.id === "personal" && unsaved ? <span aria-label="有未保存修改" className="size-1.5 shrink-0 rounded-full bg-[var(--companion-accent)]" /> : null}</span><span className="mt-1.5 hidden text-[10px] font-normal text-[var(--companion-dim)] lg:block">{item.description}</span></span>
                    {active ? <ChevronRight aria-hidden="true" className="ml-auto hidden size-3.5 lg:block" /> : null}
                  </button>
                })}
              </nav>
              <p className="mt-5 hidden px-4 text-[11px] leading-6 text-[var(--companion-dim)] lg:block">资料属于你的账户。<br />自定义模型连接保存在此浏览器。</p>
            </aside>
            <div className="min-w-0">
              <div id="profile-panel-personal" hidden={section !== "personal"}><ProfilePersonal editor={editor} /></div>
              <div id="profile-panel-subscription" hidden={section !== "subscription"}>{section === "subscription" ? <SubscriptionAccount /> : null}</div>
              <div id="profile-panel-connections" hidden={section !== "connections"}><ProfileConnections /></div>
              <div id="profile-panel-account" hidden={section !== "account"}><ProfileAccount hasUnsavedChanges={unsaved} busy={editor.busy} onOpenConnections={() => { selectSection("connections"); connectionControl.current?.focus({ preventScroll: true }) }} /></div>
            </div>
          </div>
        </div>
      </div>
      {editor.feedback ? <div role={editor.feedback.type === "error" ? "alert" : "status"} className={cn("flex shrink-0 items-start gap-3 border-t px-4 py-3 text-xs leading-6 sm:px-7", editor.feedback.type === "error" ? "border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]" : "border-[var(--companion-border)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]")}>
        {editor.feedback.type === "error" ? <CircleAlert aria-hidden="true" className="mt-1 size-4 shrink-0" /> : <Check aria-hidden="true" className="mt-1 size-4 shrink-0" />}<p className="min-w-0 flex-1 break-words">{editor.feedback.text}</p><button type="button" aria-label="关闭提示" onClick={editor.clearFeedback} className="flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-white/5"><X aria-hidden="true" className="size-3.5" /></button>
      </div> : null}
    </DashboardShell>
    </ProfileLeaveGuard>
  )
}
