"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import type { UpdateMyAgentCompanionRequest } from "@repo/contracts"
import { ArrowLeft, BookOpenText, Check, ChevronRight, CircleAlert, Heart, Loader2, MessageCircle, Save, UserRound, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import { DashboardShell } from "../../../_components/dashboard-shell"
import styles from "../../../_components/inbox/inbox-theme.module.css"
import { ProfileLeaveGuard } from "../../../profile/_components/profile-leave-guard"
import { AgentCarePanel } from "./agent-care-panel"
import { AgentEditorFields, AgentPortrait, sectionForField, type EditorSection } from "./agent-editor-fields"
import { useAgentEditor } from "./use-agent-editor"

const sections = [
  { id: "profile", label: "资料与形象", description: "名字、介绍与可见范围", icon: UserRound },
  { id: "personality", label: "性格与故事", description: "经历、语气与相处边界", icon: BookOpenText },
  { id: "opening", label: "开场与预览", description: "第一句问候与人设摘要", icon: MessageCircle },
  { id: "care", label: "关怀设置", description: "关怀偏好与发送记录", icon: Heart },
] as const

export function AgentDetailClient() {
  const searchParams = useSearchParams()
  const { profile, session } = useWebDashboardContext()
  const agentId = searchParams.get("agentId")?.trim() ?? ""
  const requestedReturn = searchParams.get("returnTo")?.trim() ?? ""
  const returnTo = requestedReturn === "/companions" || requestedReturn.startsWith("/companions?") ? requestedReturn : "/"

  if (!agentId) return <EditorUnavailable returnTo={returnTo} message="没有找到伙伴编号，请从「我的伙伴」重新打开编辑页。" />
  return <AgentEditorSession key={`${profile.id}:${session.sessionId}:${agentId}`} agentId={agentId} userId={profile.id} sessionId={session.sessionId} returnTo={returnTo} />
}

function AgentEditorSession({ agentId, userId, sessionId, returnTo }: { agentId: string; userId: string; sessionId: string; returnTo: string }) {
  const editor = useAgentEditor(agentId, userId, sessionId)
  const [section, setSection] = useState<EditorSection>("profile")
  const [careVisited, setCareVisited] = useState(false)
  const [careState, setCareState] = useState({ dirty: false, busy: false })
  const [invalidField, setInvalidField] = useState<keyof UpdateMyAgentCompanionRequest | null>(null)
  const [focusRequest, setFocusRequest] = useState(0)
  const [resetOpen, setResetOpen] = useState(false)
  const scrollArea = useRef<HTMLDivElement>(null)
  const dirty = editor.dirty || careState.dirty
  const busy = editor.busy || careState.busy

  useEffect(() => {
    if (!dirty && !busy) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = "" }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty, busy])

  useEffect(() => {
    if (invalidField) document.getElementById(`agent-field-${invalidField}`)?.focus()
  }, [invalidField, focusRequest])

  function selectSection(next: EditorSection) {
    setSection(next)
    if (next === "care") setCareVisited(true)
    scrollArea.current?.scrollTo({ top: 0, behavior: "instant" })
  }

  async function save() {
    if (busy) return
    const result = await editor.save()
    if (result.field) {
      setInvalidField(result.field)
      selectSection(sectionForField(result.field))
      setFocusRequest((request) => request + 1)
    } else if (result.ok) setInvalidField(null)
  }

  if (!editor.form) {
    if (editor.query.isError) return <EditorUnavailable returnTo={returnTo} message={editor.query.error instanceof Error ? editor.query.error.message : "伙伴资料加载失败，请稍后重试。"} retry={() => { void editor.query.refetch() }} retrying={editor.query.isFetching} />
    return <DashboardShell appearance="companion" hideHeader title="编辑伙伴"><div role="status" className="flex flex-1 items-center justify-center gap-3 text-sm text-[var(--companion-muted)]"><Loader2 aria-hidden="true" className="size-4 animate-spin" />正在加载伙伴资料…</div></DashboardShell>
  }

  const form = editor.form
  return <ProfileLeaveGuard dirty={dirty} busy={busy} unsavedDescription="离开此页会放弃未保存的伙伴资料、形象和关怀设置。已保存的内容与聊天记录不受影响。">
    <DashboardShell appearance="companion" hideHeader title="编辑伙伴">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--companion-border)] px-4 sm:px-7">
        <Link href={returnTo} aria-label={returnTo === "/" ? "返回聊天" : "返回我的伙伴"} className="flex size-9 shrink-0 items-center justify-center rounded-full text-[var(--companion-muted)] outline-offset-2 transition-colors hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)]"><ArrowLeft aria-hidden="true" className="size-4" /></Link>
        <h1 className="text-sm font-semibold tracking-wide">编辑伙伴</h1>
        <span className="ml-auto flex items-center gap-1.5 text-[11px] text-[var(--companion-muted)]">{busy ? <><Loader2 aria-hidden="true" className="size-3.5 animate-spin" />正在处理…</> : dirty ? <><span className="size-1.5 rounded-full bg-[var(--companion-accent)]" />有未保存修改</> : <><Check aria-hidden="true" className="size-3.5 text-[var(--companion-accent)]" />已保存</>}</span>
      </header>

      <div ref={scrollArea} className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:thin]">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
          <div className="mb-7"><p className="text-[10px] tracking-[0.16em] text-[var(--companion-accent)]">属于你的陪伴</p><h2 className="mt-3 text-2xl font-medium tracking-tight sm:text-3xl">让熟悉的陪伴，更懂你</h2><p className="mt-3 text-xs leading-7 text-[var(--companion-muted)] sm:text-sm">调整形象与性格，打磨第一句问候。切换分区会保留当前输入。</p></div>
          {editor.archived ? <p role="status" className="mb-5 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] px-5 py-4 text-sm leading-7 text-[var(--companion-muted)]">这位伙伴已归档，当前仅可查看。请先在 <Link href="/companions" className="text-[var(--companion-accent)] underline underline-offset-4">我的伙伴</Link> 中恢复，再继续编辑。</p> : null}
          <div className="grid items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
            <aside className="min-w-0 lg:sticky lg:top-7">
              <div className="mb-5 hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 lg:block">
                <AgentPortrait editor={editor} className="mb-4 size-16 rounded-2xl" />
                <p className="break-words text-sm font-medium [overflow-wrap:anywhere]">{form.name.trim() || "你的伙伴"}</p>
                <p className="mt-2 line-clamp-3 break-words text-xs leading-6 text-[var(--companion-muted)]">{form.headline.trim() || "写一句介绍，让角色更鲜明。"}</p>
                <p className="mt-4 border-t border-[var(--companion-border)] pt-3 text-[11px] text-[var(--companion-dim)]">{editor.archived ? "已归档" : form.status === "published" ? "可聊天" : "草稿"} · {form.visibility === "public" ? "公开" : "仅自己"}{editor.dirty ? " · 编辑中" : ""}</p>
              </div>
              <nav aria-label="伙伴编辑分区" className="flex gap-1 overflow-x-auto rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1.5 lg:flex-col lg:overflow-visible lg:border-0 lg:bg-transparent lg:p-0">
                {sections.map((item) => <button key={item.id} type="button" aria-pressed={section === item.id} aria-controls={`agent-panel-${item.id}`} onClick={() => selectSection(item.id)} className={cn("flex shrink-0 flex-1 items-center justify-center gap-2 rounded-xl px-3 py-3 text-xs outline-offset-2 transition-colors lg:justify-start lg:gap-3 lg:px-4 lg:py-3.5", section === item.id ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)]")}>
                  <item.icon aria-hidden="true" className="hidden size-4 shrink-0 sm:block" /><span className="text-left"><span className="flex items-center gap-1.5 whitespace-nowrap font-medium">{item.label}{item.id === "care" && careState.dirty ? <span aria-label="关怀设置未保存" className="size-1.5 rounded-full bg-[var(--companion-accent)]" /> : null}</span><span className="mt-1.5 hidden text-[10px] text-[var(--companion-dim)] lg:block">{item.description}</span></span>{section === item.id ? <ChevronRight aria-hidden="true" className="ml-auto hidden size-3.5 lg:block" /> : null}
                </button>)}
              </nav>
              <p className="mt-5 hidden px-4 text-[11px] leading-6 text-[var(--companion-dim)] lg:block">资料、性格与开场白一起保存。<br />关怀设置单独保存。</p>
            </aside>
            <div className="min-w-0">
              <form id="agent-editor-form" noValidate onSubmit={(event) => { event.preventDefault(); void save() }} hidden={section === "care"}>
                <fieldset disabled={careState.busy} className="min-w-0"><AgentEditorFields editor={editor} section={section} invalidField={invalidField} onFieldChange={() => setInvalidField(null)} /></fieldset>
              </form>
              <div id="agent-panel-care" hidden={section !== "care"}>{careVisited ? <AgentCarePanel agentId={agentId} userId={userId} sessionId={sessionId} disabled={editor.busy || editor.archived} onStateChange={setCareState} /> : null}</div>
            </div>
          </div>
        </div>
      </div>

      {editor.feedback ? <div role={editor.feedback.type === "error" ? "alert" : "status"} className={cn("flex shrink-0 items-start gap-3 border-t px-4 py-3 text-xs leading-6 sm:px-7", editor.feedback.type === "error" ? "border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]" : "border-[var(--companion-border)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]")}>
        {editor.feedback.type === "error" ? <CircleAlert aria-hidden="true" className="mt-1 size-4 shrink-0" /> : <Check aria-hidden="true" className="mt-1 size-4 shrink-0" />}<p className="max-h-24 min-w-0 flex-1 overflow-y-auto break-words">{editor.feedback.text}</p><button type="button" aria-label="关闭提示" onClick={editor.clearFeedback} className="flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-white/5"><X aria-hidden="true" className="size-3.5" /></button>
      </div> : null}

      {section !== "care" ? <footer className="shrink-0 border-t border-[var(--companion-border)] bg-[var(--companion-panel)] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-7">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-end gap-3">
          <p className="mr-auto hidden text-xs text-[var(--companion-muted)] sm:block">{editor.operation === "upload" ? "上传完成后，请保存伙伴资料。" : editor.dirty ? "资料、性格与开场白有未保存修改" : "修改会在保存后生效"}</p>
          <Button type="button" variant="ghost" className="rounded-full px-4 text-xs text-[var(--companion-muted)]" disabled={!editor.dirty || busy || editor.archived} onClick={() => setResetOpen(true)}>还原修改</Button>
          <Button type="submit" form="agent-editor-form" disabled={!editor.dirty || busy || editor.archived} className="min-w-28 rounded-full bg-[var(--companion-accent)] px-5 text-xs text-[var(--companion-accent-strong)] hover:bg-[var(--companion-accent)]/90">{editor.operation === "save" ? <Loader2 aria-hidden="true" className="size-3.5 animate-spin" /> : <Save aria-hidden="true" className="size-3.5" />}{editor.operation === "save" ? "正在保存…" : "保存伙伴"}</Button>
        </div>
      </footer> : null}
    </DashboardShell>

    <Dialog open={resetOpen} onOpenChange={setResetOpen}><DialogContent className={cn(styles.theme, "dark rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6 sm:max-w-md")}><DialogHeader><DialogTitle>还原伙伴资料？</DialogTitle><DialogDescription className="text-xs leading-7 text-[var(--companion-muted)]">资料、形象、性格和开场白将恢复为上次保存的内容。关怀设置不受影响。</DialogDescription></DialogHeader><DialogFooter className="m-0 mt-3 gap-2 rounded-none border-0 bg-transparent p-0"><DialogClose asChild><Button type="button" variant="ghost" className="rounded-full">继续编辑</Button></DialogClose><Button type="button" disabled={busy} className="rounded-full" onClick={() => { if (busy) return; editor.reset(); setInvalidField(null); setResetOpen(false) }}>确认还原</Button></DialogFooter></DialogContent></Dialog>
  </ProfileLeaveGuard>
}

function EditorUnavailable({ returnTo, message, retry, retrying }: { returnTo: string; message: string; retry?: () => void; retrying?: boolean }) {
  return <DashboardShell appearance="companion" hideHeader title="编辑伙伴"><div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-12 text-center"><CircleAlert aria-hidden="true" className="mb-4 size-7 text-[var(--companion-accent)]" /><h1 className="text-lg font-medium">暂时无法打开这位伙伴</h1><p role="alert" className="mt-3 max-w-md break-words text-sm leading-7 text-[var(--companion-muted)]">{message}</p><div className="mt-6 flex flex-wrap justify-center gap-3"><Button asChild variant="outline" className="rounded-full"><Link href={returnTo}><ArrowLeft aria-hidden="true" className="size-3.5" />返回{ returnTo === "/" ? "聊天" : "我的伙伴"}</Link></Button>{retry ? <Button type="button" disabled={retrying} onClick={retry} className="rounded-full">{retrying ? "重新加载中…" : "重新加载"}</Button> : null}</div></div></DashboardShell>
}
