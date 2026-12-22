"use client"

import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import type { AgentMemory, CompanionLibraryItem } from "@repo/contracts"
import { Brain, CircleAlert, LoaderCircle, MessageCircle, Save, UserRound } from "lucide-react"
import { AgentAvatar } from "@/components/agent-avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"

type MemoryInput = { type: string; content: string; importance: number }
type MemoryEditorDialogProps = {
  agent: Pick<CompanionLibraryItem, "id" | "name" | "imageKey">
  memory: AgentMemory | null
  busy: boolean
  error: string | null
  onSave: (input: MemoryInput) => Promise<boolean>
  onClose: () => void
  onRestoreFocus: () => void
}
type FieldErrors = Partial<Record<keyof MemoryInput, string>>

const typeSuggestions = [
  { value: "preference", label: "偏好" },
  { value: "boundary", label: "边界" },
  { value: "goal", label: "目标" },
  { value: "fact", label: "事实" },
]
const importanceLabels = ["很轻", "较轻", "一般", "重要", "很重要"]
const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit",
})

function formatDate(value: number) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "暂无记录" : dateFormatter.format(date)
}

export function MemoryEditorDialog({ agent, memory, busy, error, onSave, onClose, onRestoreFocus }: MemoryEditorDialogProps) {
  const formId = useId()
  const typeId = useId()
  const contentId = useId()
  const importanceId = useId()
  const [initial] = useState<MemoryInput>(() => ({
    type: memory?.type ?? "fact",
    content: memory?.content ?? "",
    importance: memory?.importance ?? 3,
  }))
  const [draft, setDraft] = useState(initial)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submissionFailed, setSubmissionFailed] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const typeInput = useRef<HTMLInputElement | null>(null)
  const contentInput = useRef<HTMLTextAreaElement | null>(null)
  const continueEditing = useRef<HTMLButtonElement | null>(null)
  const form = useRef<HTMLFormElement | null>(null)
  const restoreEditorFocus = useRef<HTMLElement | null>(null)
  const savingLock = useRef(false)
  const mounted = useRef(false)
  const pending = busy || saving
  const deleted = memory?.status === "deleted"
  const dirty = draft.type.trim() !== initial.type.trim()
    || draft.content.trim() !== initial.content.trim()
    || draft.importance !== initial.importance
  const visibleError = localError ?? error ?? (submissionFailed ? "记忆暂时未能保存，内容已保留，请稍后重试。" : null)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (!dirty && !pending) return
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", warnBeforeLeaving)
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving)
  }, [dirty, pending])

  useEffect(() => {
    if (confirmDiscard) {
      continueEditing.current?.focus()
    } else if (restoreEditorFocus.current) {
      restoreEditorFocus.current.focus()
      restoreEditorFocus.current = null
    }
  }, [confirmDiscard])

  function changeField<K extends keyof MemoryInput>(field: K, value: MemoryInput[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
    setFieldErrors((current) => ({ ...current, [field]: undefined }))
    setLocalError(null)
    setSubmissionFailed(false)
  }

  function requestClose() {
    if (pending || savingLock.current) return
    if (confirmDiscard) {
      setConfirmDiscard(false)
      return
    }
    if (!dirty) {
      onClose()
      return
    }
    const activeElement = document.activeElement
    restoreEditorFocus.current = activeElement instanceof HTMLElement && form.current?.contains(activeElement)
      ? activeElement
      : contentInput.current
    setConfirmDiscard(true)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || savingLock.current || deleted) return
    const input = { type: draft.type.trim(), content: draft.content.trim(), importance: draft.importance }
    const errors: FieldErrors = {}
    if (!input.type || input.type.length > 80) errors.type = "请填写 1–80 个字符的类型。"
    if (!input.content || input.content.length > 2000) errors.content = "请填写 1–2000 个字符的记忆内容。"
    if (!Number.isInteger(input.importance) || input.importance < 1 || input.importance > 5) errors.importance = "请选择 1–5 之间的重要度。"
    setFieldErrors(errors)
    if (Object.keys(errors).length) {
      if (errors.type) typeInput.current?.focus()
      else if (errors.content) contentInput.current?.focus()
      return
    }

    savingLock.current = true
    setSaving(true)
    setLocalError(null)
    setSubmissionFailed(false)
    try {
      const saved = await onSave(input)
      if (!saved && mounted.current) setSubmissionFailed(true)
    } catch {
      if (mounted.current) setLocalError("记忆暂时未能保存，内容已保留，请稍后重试。")
    } finally {
      savingLock.current = false
      if (mounted.current) setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) requestClose() }}>
      <DialogContent
        className={cn(styles.theme, "dark flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-0 sm:max-w-xl sm:rounded-3xl")}
        showCloseButton={!pending}
        onCloseAutoFocus={(event) => { event.preventDefault(); onRestoreFocus() }}
        onEscapeKeyDown={(event) => { event.preventDefault(); requestClose() }}
        onPointerDownOutside={(event) => { event.preventDefault(); requestClose() }}
      >
        <DialogHeader className="shrink-0 border-b border-[var(--companion-border)] px-5 py-5 pr-12 sm:px-6 sm:pr-14">
          <div className="mb-2 flex min-w-0 items-center gap-2.5">
            <AgentAvatar name={agent.name} imageKey={agent.imageKey} className="size-8 rounded-full border-[var(--companion-border)] text-[10px]" fallbackClassName="bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" />
            <span className="min-w-0 truncate text-xs text-[var(--companion-muted)]">与 {agent.name} 的记忆</span>
          </div>
          <DialogTitle className="flex items-center gap-2 text-lg leading-7">
            <Brain aria-hidden="true" className="size-4 shrink-0 text-[var(--companion-accent)]" />
            {confirmDiscard ? "放弃这次修改？" : memory ? "编辑记忆" : "记下一件事"}
          </DialogTitle>
          <DialogDescription className="text-xs leading-6 text-[var(--companion-muted)]">
            {confirmDiscard ? "未保存的内容会丢失，已保存的记忆不受影响。" : "整理希望伙伴记住的事，让之后的对话更贴近你。"}
          </DialogDescription>
        </DialogHeader>

        {confirmDiscard ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 text-sm leading-7 text-[var(--companion-muted)] sm:px-6">你可以继续编辑，也可以放弃修改并关闭窗口。</div>
        ) : null}

        <form ref={form} id={formId} noValidate hidden={confirmDiscard} onSubmit={(event) => { void submit(event) }} className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 [scrollbar-width:thin] sm:px-6", confirmDiscard && "hidden")}>
          <div className="space-y-5">
            {memory?.status === "disabled" || deleted ? (
              <p className="rounded-xl border border-[var(--companion-border)] bg-[var(--companion-elevated)] px-3.5 py-3 text-xs leading-6 text-[var(--companion-muted)]">
                <span className="font-medium text-[var(--companion-fg)]">{deleted ? "已删除" : "已停用"}</span>
                {deleted ? " · 这条记忆无法再编辑。" : " · 保存修改不会自动启用这条记忆。"}
              </p>
            ) : null}

            <div className="space-y-2">
              <label className="text-xs font-medium" htmlFor={typeId}>记忆类型</label>
              <Input ref={typeInput} id={typeId} value={draft.type} onChange={(event) => changeField("type", event.target.value)} disabled={pending || deleted} maxLength={80} required autoComplete="off" aria-invalid={Boolean(fieldErrors.type)} aria-describedby={`${typeId}-help${fieldErrors.type ? ` ${typeId}-error` : ""}`} placeholder="选择下方建议，或输入自定义类型" className="h-11 rounded-xl bg-[var(--companion-bg)] dark:bg-[var(--companion-bg)]" />
              <div className="flex flex-wrap gap-1.5" aria-label="常用记忆类型">
                {typeSuggestions.map((item) => <Button key={item.value} type="button" size="sm" variant="outline" disabled={pending || deleted} aria-pressed={draft.type.trim() === item.value} onClick={() => changeField("type", item.value)} className={cn("h-8 rounded-full px-3 text-[11px]", draft.type.trim() === item.value && "border-[var(--companion-accent)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)] dark:bg-[var(--companion-accent-soft)]")}>{item.label}</Button>)}
              </div>
              <p id={`${typeId}-help`} className="text-[11px] leading-5 text-[var(--companion-dim)]">可以保留原有的自定义类型，最多 80 个字符。</p>
              {fieldErrors.type ? <p id={`${typeId}-error`} role="alert" className="text-xs text-[var(--companion-danger)]">{fieldErrors.type}</p> : null}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3"><label className="text-xs font-medium" htmlFor={contentId}>记忆内容</label><span className="text-[11px] tabular-nums text-[var(--companion-dim)]">{draft.content.length}/2000</span></div>
              <Textarea ref={contentInput} id={contentId} value={draft.content} onChange={(event) => changeField("content", event.target.value)} disabled={pending || deleted} maxLength={2000} required aria-invalid={Boolean(fieldErrors.content)} aria-describedby={`${contentId}-help${fieldErrors.content ? ` ${contentId}-error` : ""}`} placeholder="例如：我喜欢在睡前聊轻松的日常，不想讨论工作。" className="field-sizing-fixed min-h-36 resize-y rounded-xl bg-[var(--companion-bg)] p-3 text-sm leading-7 dark:bg-[var(--companion-bg)]" />
              <p id={`${contentId}-help`} className="text-[11px] leading-5 text-[var(--companion-dim)]">一次记录一件明确的事，便于之后查看和调整。</p>
              {fieldErrors.content ? <p id={`${contentId}-error`} role="alert" className="text-xs text-[var(--companion-danger)]">{fieldErrors.content}</p> : null}
            </div>

            <fieldset disabled={pending || deleted} aria-describedby={`${importanceId}-help${fieldErrors.importance ? ` ${importanceId}-error` : ""}`}>
              <legend className="mb-3 text-xs font-medium">重要度</legend>
              <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                {importanceLabels.map((label, index) => {
                  const value = index + 1
                  return <label key={value} className="relative min-w-0 cursor-pointer">
                    <input type="radio" name={importanceId} value={value} checked={draft.importance === value} onChange={() => changeField("importance", value)} className="peer sr-only" />
                    <span className="flex flex-col items-center gap-1 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] px-1 py-2.5 text-[var(--companion-muted)] transition-colors peer-checked:border-[var(--companion-accent)] peer-checked:bg-[var(--companion-accent-soft)] peer-checked:text-[var(--companion-accent)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--companion-accent)] peer-disabled:cursor-not-allowed peer-disabled:opacity-50"><span className="text-sm font-medium tabular-nums">{value}</span><span className="text-[10px]">{label}</span></span>
                  </label>
                })}
              </div>
              <p id={`${importanceId}-help`} className="mt-2 text-[11px] leading-5 text-[var(--companion-dim)]">数字越大，表示这件事对你越重要。</p>
              {fieldErrors.importance ? <p id={`${importanceId}-error`} role="alert" className="mt-2 text-xs text-[var(--companion-danger)]">{fieldErrors.importance}</p> : null}
            </fieldset>

            <section className="border-t border-[var(--companion-border)] pt-5" aria-labelledby={`${formId}-source`}>
                <h3 id={`${formId}-source`} className="flex items-center gap-2 text-xs font-medium"><MessageCircle aria-hidden="true" className="size-3.5 text-[var(--companion-accent)]" />来源消息</h3>
                {memory?.sourceMessage ? (
                  <div className="mt-3 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] p-3.5">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-5 text-[var(--companion-dim)]"><UserRound aria-hidden="true" className="size-3 shrink-0" /><span className="min-w-0 break-words [overflow-wrap:anywhere]">{memory.sourceMessage.role === "user" ? "你的消息" : `${agent.name}的回复`}</span><time>{formatDate(memory.sourceMessage.createdAtMs)}</time></p>
                    <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-7 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{memory.sourceMessage.content}</p>
                  </div>
                ) : <p className="mt-3 text-xs leading-6 text-[var(--companion-dim)]">未关联来源消息。</p>}
                {memory ? <dl className="mt-4 grid gap-3 text-[11px] leading-5 sm:grid-cols-2"><div><dt className="text-[var(--companion-dim)]">创建时间</dt><dd className="mt-1 text-[var(--companion-muted)]">{formatDate(memory.createdAtMs)}</dd></div><div><dt className="text-[var(--companion-dim)]">最近更新</dt><dd className="mt-1 text-[var(--companion-muted)]">{formatDate(memory.updatedAtMs)}</dd></div></dl> : null}
              </section>
          </div>
        </form>

        <div className="shrink-0 border-t border-[var(--companion-border)] bg-[var(--companion-panel)] px-5 py-4 sm:px-6">
          {!confirmDiscard && visibleError ? <p role="alert" className="mb-3 flex max-h-24 items-start gap-2 overflow-y-auto rounded-xl bg-[var(--companion-danger-bg)] px-3 py-2.5 text-xs leading-6 text-[var(--companion-danger)]"><CircleAlert aria-hidden="true" className="mt-1 size-3.5 shrink-0" /><span className="min-w-0 break-words [overflow-wrap:anywhere]">{visibleError}</span></p> : null}
          <DialogFooter className="m-0 flex-row flex-wrap items-center justify-end gap-2 rounded-none border-0 bg-transparent p-0">
            {confirmDiscard ? <>
              <Button ref={continueEditing} type="button" variant="ghost" disabled={pending} onClick={() => setConfirmDiscard(false)} className="h-10 rounded-full px-4 text-xs">继续编辑</Button>
              <Button type="button" variant="destructive" disabled={pending} onClick={() => { if (!pending && !savingLock.current) onClose() }} className="h-10 rounded-full px-4 text-xs">放弃并关闭</Button>
            </> : <>
              <span aria-live="polite" className="mr-auto text-[11px] text-[var(--companion-dim)]">{pending ? "正在保存…" : dirty ? "有未保存的修改" : memory ? "修改后可保存" : "只属于这位伙伴"}</span>
              <Button type="button" variant="ghost" disabled={pending} onClick={requestClose} className="h-10 rounded-full px-4 text-xs">取消</Button>
              <Button type="submit" form={formId} disabled={pending || deleted || (Boolean(memory) && !dirty)} className="h-10 rounded-full px-4 text-xs">{pending ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <Save aria-hidden="true" className="size-3.5" />}{pending ? "保存中…" : memory ? "保存修改" : "添加记忆"}</Button>
            </>}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
