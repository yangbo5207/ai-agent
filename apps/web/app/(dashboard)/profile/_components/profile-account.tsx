"use client"

import Link from "next/link"
import { useEffect, useId, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import type { UserProfileResponse } from "@repo/contracts"
import { ArrowUpRight, BadgeCheck, Check, Copy, Heart, LoaderCircle, LockKeyhole, LogOut, MessagesSquare, PlugZap, UserRound } from "lucide-react"
import { logoutByApi } from "@/auth/logout-client"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"

const dateFormatter = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric" })
const dateTimeFormatter = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })
const accountStatuses: Record<UserProfileResponse["status"], string> = { active: "正常", suspended: "已暂停", deleted: "已删除" }
const accountRoles: Record<string, string> = { web_user: "普通用户", admin_user: "管理员", admin_owner: "站点所有者" }

function formatDate(value: number | null, withTime = false) {
  if (value === null) return "暂无记录"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "暂无记录"
  return (withTime ? dateTimeFormatter : dateFormatter).format(date)
}

export function ProfileAccount({ onOpenConnections, hasUnsavedChanges, busy }: { onOpenConnections: () => void; hasUnsavedChanges: boolean; busy: boolean }) {
  const { profile, session } = useWebDashboardContext()
  const router = useRouter()
  const accountHeadingId = useId()
  const privacyHeadingId = useId()
  const accountId = profile.id
  const [copying, setCopying] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null)
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const signingOutRef = useRef(false)
  const mountedRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => { setCopyFeedback(null) }, [accountId])

  async function copyAccountId() {
    if (copying) return
    setCopying(true)
    setCopyFeedback(null)
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable")
      await navigator.clipboard.writeText(accountId)
      if (mountedRef.current) setCopyFeedback({ kind: "success", text: "用户 ID 已复制。" })
    } catch {
      if (mountedRef.current) setCopyFeedback({ kind: "error", text: "浏览器未允许复制。可以展开用户 ID，选中文字手动复制。" })
    } finally {
      if (mountedRef.current) setCopying(false)
    }
  }

  async function signOut() {
    if (signingOutRef.current || busy) return
    signingOutRef.current = true
    setSigningOut(true)
    try {
      await logoutByApi()
    } catch {
      // logoutByApi clears this browser's session even if the server request
      // fails. Do not render transport errors that may contain credentials.
    } finally {
      router.replace("/login")
    }
  }

  return (
    <div className="space-y-5">
      <section aria-labelledby={accountHeadingId} className="overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] sm:rounded-3xl">
        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--companion-border)] px-5 py-5 sm:px-6">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><UserRound className="size-4" /></span>
          <div className="min-w-0 flex-1"><h2 id={accountHeadingId} className="text-sm font-medium text-[var(--companion-fg)]">账户信息</h2><p className="mt-1 text-xs text-[var(--companion-muted)]">你的身份，以及这段陪伴的起点。</p></div>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px]", profile.status === "active" ? "border-[#41564c] bg-[#25332d] text-[#afcbbd]" : "border-[var(--companion-border)] bg-[var(--companion-elevated)] text-[var(--companion-muted)]")}><BadgeCheck className="size-3" />{accountStatuses[profile.status]}</span>
        </div>
        <dl className="grid gap-x-8 gap-y-5 p-5 sm:grid-cols-2 sm:p-6">
          <div className="min-w-0"><dt className="text-[11px] text-[var(--companion-dim)]">账户角色</dt><dd className="mt-2 flex flex-wrap gap-1.5 text-xs leading-6 text-[var(--companion-fg)]">{profile.roles.length ? profile.roles.map((role) => <span key={role} className="max-w-full break-words rounded-md bg-[var(--companion-elevated)] px-2 [overflow-wrap:anywhere]">{accountRoles[role] ?? role.replaceAll("_", " ")}</span>) : "暂无角色"}</dd></div>
          <div><dt className="text-[11px] text-[var(--companion-dim)]">加入时间</dt><dd className="mt-2 text-xs leading-6 text-[var(--companion-fg)]">{formatDate(profile.createdAtMs)}</dd></div>
          <div><dt className="text-[11px] text-[var(--companion-dim)]">最近登录</dt><dd className="mt-2 text-xs leading-6 text-[var(--companion-fg)]">{formatDate(profile.lastLoginAtMs, true)}</dd></div>
          <div><dt className="text-[11px] text-[var(--companion-dim)]">当前登录有效期至</dt><dd className="mt-2 text-xs leading-6 text-[var(--companion-fg)]">{formatDate(session.expiresAtMs, true)}</dd></div>
        </dl>
        <div className="border-t border-[var(--companion-border)] px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <details className="min-w-0 flex-1 text-xs text-[var(--companion-muted)]">
              <summary className="w-fit cursor-pointer rounded-sm py-1.5 text-[11px] outline-offset-4">用户 ID <span className="ml-1 font-mono text-[10px] text-[var(--companion-dim)]">{accountId.length > 20 ? `${accountId.slice(0, 8)}…${accountId.slice(-6)}` : accountId}</span></summary>
              <p className="mt-2 break-all rounded-lg border border-[var(--companion-border)] bg-[var(--companion-bg)] p-3 font-mono text-[11px] leading-5 text-[var(--companion-fg)] select-all">{accountId}</p>
            </details>
            <Button type="button" variant="ghost" disabled={copying} onClick={() => { void copyAccountId() }} className="h-8 rounded-full px-3 text-[11px] text-[var(--companion-muted)]">{copying ? <LoaderCircle className="size-3.5 animate-spin" /> : copyFeedback?.kind === "success" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}复制用户 ID</Button>
          </div>
          {copyFeedback ? <p role={copyFeedback.kind === "error" ? "alert" : "status"} className={cn("mt-2 text-[11px] leading-6", copyFeedback.kind === "error" ? "text-[var(--companion-danger)]" : "text-[var(--companion-accent)]")}>{copyFeedback.text}</p> : null}
        </div>
      </section>

      <section aria-labelledby={privacyHeadingId} className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:rounded-3xl sm:p-6">
        <div className="flex items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><LockKeyhole className="size-4" /></span><div><h2 id={privacyHeadingId} className="text-sm font-medium text-[var(--companion-fg)]">关于你的数据</h2><p className="mt-1 text-xs text-[var(--companion-muted)]">了解哪些内容会被分享，哪些操作会保留记录。</p></div></div>
        <div className="mt-5 divide-y divide-[var(--companion-border)]">
          <div className="flex items-start gap-3 pb-5"><Heart className="mt-1 size-4 shrink-0 text-[var(--companion-dim)]" /><div className="min-w-0"><h3 className="text-xs font-medium text-[var(--companion-fg)]">公开角色，保留私人对话</h3><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">公开且可聊天的伙伴会在发现页展示角色资料和形象，公开资料不包含你的聊天记录与记忆。</p><Link href="/companions" className={cn(styles.accentLink, "mt-2 inline-flex items-center gap-1 text-[11px] outline-offset-4")}>管理伙伴的可见性<ArrowUpRight className="size-3" /></Link></div></div>
          <div className="flex items-start gap-3 py-5"><PlugZap className="mt-1 size-4 shrink-0 text-[var(--companion-dim)]" /><div className="min-w-0"><h3 className="text-xs font-medium text-[var(--companion-fg)]">模型服务如何参与对话</h3><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">模型请求会经本项目 API 发送到选定的模型服务。请求会包含生成回复所需的对话上下文。</p><button type="button" onClick={onOpenConnections} className="mt-2 inline-flex items-center gap-1 rounded-sm text-[11px] text-[var(--companion-accent)] outline-offset-4">查看模型连接<ArrowUpRight className="size-3" /></button></div></div>
          <div className="flex items-start gap-3 pt-5"><MessagesSquare className="mt-1 size-4 shrink-0 text-[var(--companion-dim)]" /><div className="min-w-0"><h3 className="text-xs font-medium text-[var(--companion-fg)]">退出后，陪伴的记录还在</h3><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">退出登录不会删除云端保存的伙伴资料、聊天和记忆。再次登录同一账户后，可以继续使用。</p></div></div>
        </div>
      </section>

      <Dialog open={logoutOpen} onOpenChange={(open) => { if (!signingOut) setLogoutOpen(open) }}>
        <div className="flex flex-col items-start gap-4 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:flex-row sm:items-center sm:justify-between sm:rounded-3xl sm:px-6">
          <div><h2 className="text-sm font-medium text-[var(--companion-fg)]">退出当前登录</h2><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">离开这个浏览器中的账户，聊天资料会保留。</p></div>
          <DialogTrigger asChild><Button type="button" variant="outline" disabled={signingOut || busy} className="h-10 rounded-full px-5 text-xs text-[var(--companion-muted)]"><LogOut className="size-3.5" />退出当前登录</Button></DialogTrigger>
        </div>
        <DialogContent showCloseButton={!signingOut} className={cn(styles.theme, "dark gap-5 rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6 sm:max-w-md")}>
          <DialogHeader><span className="mb-2 flex size-10 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><LogOut className="size-4" /></span><DialogTitle className="text-lg leading-7">退出当前登录？</DialogTitle><DialogDescription className="text-xs leading-7 text-[var(--companion-muted)]">退出后需要重新登录。你的伙伴资料、聊天和记忆会继续保留，不会因退出而删除。</DialogDescription></DialogHeader>
          {hasUnsavedChanges ? <p className="rounded-xl bg-[var(--companion-accent-soft)] px-4 py-3 text-xs leading-6 text-[var(--companion-accent)]">你还有未保存的名称或头像。退出会放弃这些修改。</p> : null}
          <DialogFooter className="m-0 gap-2 rounded-none border-0 bg-transparent p-0"><DialogClose asChild><Button type="button" variant="ghost" disabled={signingOut} className="rounded-full px-5">留在这里</Button></DialogClose><Button type="button" disabled={signingOut || busy} onClick={() => { void signOut() }} className="rounded-full px-5">{signingOut ? <LoaderCircle className="size-3.5 animate-spin" /> : <LogOut className="size-3.5" />}{signingOut ? "正在退出…" : "确认退出"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
