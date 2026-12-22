"use client"

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react"
import { CheckCircle2, ChevronDown, CircleAlert, Eye, EyeOff, FlaskConical, LoaderCircle, PlugZap, Save } from "lucide-react"
import { Switch } from "@repo/ui/switch"
import type { LocalLlmConfigItem } from "@/auth/local-llm-config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { connectionRequestKey, createConnectionDraft, normalizeConnectionDraft, protocolLabel, validateConnection, type ConnectionTestResult } from "./connection-model"
import { useConnectionTest } from "./use-connection-test"

type Field = "name" | "baseURL" | "model" | "apiKey" | "providerName"
type FieldErrors = Partial<Record<Field, string>>
type ConnectionEditorDialogProps = {
  item: LocalLlmConfigItem | null
  busy: boolean
  error: string | null
  onSave: (draft: LocalLlmConfigItem, activate: boolean) => Promise<boolean>
  onClose: () => void
  onRestoreFocus: () => void
  onTestResult?: (item: LocalLlmConfigItem, result: ConnectionTestResult) => void
}

const fieldOrder: Field[] = ["name", "baseURL", "model", "apiKey", "providerName"]
const comparedFields = [...fieldOrder, "wireApi", "reasoningEffort", "enabled"] as const
const inputClass = "h-11 rounded-xs bg-[var(--companion-bg)] px-3 dark:bg-[var(--companion-bg)]"

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} role="alert" className="text-xs leading-6 text-[var(--companion-danger)]">{message}</p> : null
}

export function ConnectionEditorDialog({ item, busy, error, onSave, onClose, onRestoreFocus, onTestResult }: ConnectionEditorDialogProps) {
  const formId = useId()
  const [initial] = useState<LocalLlmConfigItem>(() => item ? { ...item } : createConnectionDraft())
  const [draft, setDraft] = useState(initial)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [showKey, setShowKey] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [saving, setSaving] = useState<"save" | "activate" | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const [testFailure, setTestFailure] = useState<string | null>(null)
  const fields = useRef<Partial<Record<Field, HTMLInputElement | null>>>({})
  const form = useRef<HTMLFormElement | null>(null)
  const continueButton = useRef<HTMLButtonElement | null>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const savingLock = useRef(false)
  const mounted = useRef(false)
  const currentDraft = useRef(draft)
  currentDraft.current = draft
  const connectionTest = useConnectionTest()
  const latestTest = useRef(connectionTest)
  latestTest.current = connectionTest
  const pending = busy || saving !== null
  const dirty = comparedFields.some((field) => draft[field] !== initial[field])
  const normalized = normalizeConnectionDraft(draft)
  const result = connectionTest.result?.requestKey === connectionRequestKey(normalized) ? connectionTest.result : null
  const feedback = error || (saveFailed ? "连接暂时未能保存，填写的内容已保留，请重试。" : null)

  // Keep the secret in the input's live value, not a rendered HTML attribute.
  const attachKeyInput = useCallback((node: HTMLInputElement | null) => {
    fields.current.apiKey = node
    if (node) node.value = currentDraft.current.apiKey
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; latestTest.current.cancel() }
  }, [])

  useEffect(() => {
    if (!dirty && !pending) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = "" }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty, pending])

  useEffect(() => {
    if (discard) continueButton.current?.focus()
    else if (previousFocus.current) {
      previousFocus.current.focus()
      previousFocus.current = null
    }
  }, [discard])

  function clearTest() {
    connectionTest.cancel()
    connectionTest.clear()
    setTestFailure(null)
  }

  function changeField<K extends keyof LocalLlmConfigItem>(field: K, value: LocalLlmConfigItem[K]) {
    if (pending || savingLock.current) return
    clearTest()
    setDraft((current) => ({ ...current, [field]: value, ...(field === "wireApi" && value !== "responses" ? { reasoningEffort: undefined } : {}) }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    setSaveFailed(false)
  }

  function validate(forTest = false) {
    const next = normalizeConnectionDraft(currentDraft.current)
    const nextErrors = validateConnection(next)
    if (forTest) {
      delete nextErrors.name
      delete nextErrors.providerName
    }
    setErrors(nextErrors)
    const first = fieldOrder.find((field) => nextErrors[field])
    if (first) {
      if (first === "providerName") setAdvanced(true)
      requestAnimationFrame(() => fields.current[first]?.focus())
      return null
    }
    return next
  }

  function requestClose() {
    if (pending || savingLock.current) return
    clearTest()
    if (discard) { setDiscard(false); return }
    if (!dirty) { onClose(); return }
    const activeElement = document.activeElement
    previousFocus.current = activeElement instanceof HTMLElement && form.current?.contains(activeElement) ? activeElement : fields.current.name ?? null
    setDiscard(true)
  }

  async function save(activate: boolean) {
    if (pending || savingLock.current) return
    const next = validate()
    if (!next) return
    clearTest()
    savingLock.current = true
    setSaving(activate ? "activate" : "save")
    setSaveFailed(false)
    try {
      const saved = await onSave({ ...next, enabled: activate ? true : next.enabled }, activate)
      if (!saved && mounted.current) setSaveFailed(true)
    } catch {
      if (mounted.current) setSaveFailed(true)
    } finally {
      savingLock.current = false
      if (mounted.current) setSaving(null)
    }
  }

  async function testConnection() {
    if (pending || connectionTest.busy || savingLock.current) return
    const next = validate(true)
    if (!next) return
    connectionTest.clear()
    setTestFailure(null)
    try {
      const tested = await connectionTest.test(next)
      if (tested && mounted.current) onTestResult?.(next, tested)
    }
    catch { if (mounted.current) setTestFailure("测试暂时未能完成，请稍后重试。") }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save(false)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) requestClose() }}>
      <DialogContent
        className={cn(styles.theme, "dark flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-xs border border-[var(--companion-border)] bg-[var(--companion-panel)] p-0 sm:max-w-xl [&_[data-slot=dialog-close]]:rounded-xs")}
        showCloseButton={!pending}
        onCloseAutoFocus={(event) => { event.preventDefault(); onRestoreFocus() }}
        onEscapeKeyDown={(event) => { event.preventDefault(); requestClose() }}
        onPointerDownOutside={(event) => { event.preventDefault(); requestClose() }}
      >
        <DialogHeader className="shrink-0 border-b border-[var(--companion-border)] px-5 py-5 pr-12 sm:px-6 sm:pr-14">
          <DialogTitle className="flex items-center gap-2 text-lg leading-7">
            <PlugZap aria-hidden="true" className="size-4 shrink-0 text-[var(--companion-accent)]" />
            {discard ? "放弃这次修改？" : item ? "编辑模型连接" : "添加模型连接"}
          </DialogTitle>
          <DialogDescription className="text-xs leading-6 text-[var(--companion-muted)]">
            {discard ? "未保存的内容会丢失，原来的连接设置不受影响。" : "填写服务商提供的接口信息，保存在当前浏览器。"}
          </DialogDescription>
        </DialogHeader>

        {discard ? <p className="min-h-0 flex-1 overflow-y-auto px-5 py-5 text-sm leading-7 text-[var(--companion-muted)] sm:px-6">可以继续编辑，也可以放弃当前内容并关闭窗口。</p> : null}

        <form ref={form} id={formId} hidden={discard} noValidate autoComplete="off" onSubmit={submit} className={cn("min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 [scrollbar-width:thin] sm:px-6", discard && "hidden")}>
          <div className="space-y-2">
            <label htmlFor={`${formId}-name`} className="text-xs font-medium">连接名称</label>
            <Input ref={(node) => { fields.current.name = node }} id={`${formId}-name`} value={draft.name} maxLength={80} required disabled={pending} onChange={(event) => changeField("name", event.target.value)} placeholder="给这条连接起个容易识别的名字" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? `${formId}-name-error` : undefined} className={inputClass} />
            <FieldError id={`${formId}-name-error`} message={errors.name} />
          </div>

          <div className="space-y-2">
            <label htmlFor={`${formId}-baseURL`} className="text-xs font-medium">服务地址 <span className="font-normal text-[var(--companion-dim)]">Base URL</span></label>
            <Input ref={(node) => { fields.current.baseURL = node }} id={`${formId}-baseURL`} type="url" value={draft.baseURL} maxLength={300} required disabled={pending} onChange={(event) => changeField("baseURL", event.target.value)} placeholder="https://api.example.com/v1" spellCheck={false} autoCapitalize="none" aria-invalid={Boolean(errors.baseURL)} aria-describedby={`${formId}-url-help${errors.baseURL ? ` ${formId}-url-error` : ""}`} className={inputClass} />
            <p id={`${formId}-url-help`} className="text-[11px] leading-6 text-[var(--companion-dim)]">填写服务根地址，不要包含 /chat/completions 或 /responses 等具体接口路径。</p>
            <FieldError id={`${formId}-url-error`} message={errors.baseURL} />
          </div>

          <div className="space-y-2">
            <label htmlFor={`${formId}-model`} className="text-xs font-medium">模型名称</label>
            <Input ref={(node) => { fields.current.model = node }} id={`${formId}-model`} value={draft.model} maxLength={120} required disabled={pending} onChange={(event) => changeField("model", event.target.value)} placeholder="填写服务商提供的完整模型 ID" spellCheck={false} autoCapitalize="none" aria-invalid={Boolean(errors.model)} aria-describedby={errors.model ? `${formId}-model-error` : undefined} className={inputClass} />
            <FieldError id={`${formId}-model-error`} message={errors.model} />
          </div>

          <div className="space-y-2">
            <label htmlFor={`${formId}-apiKey`} className="text-xs font-medium">API 密钥</label>
            <div className="relative">
              <Input ref={attachKeyInput} id={`${formId}-apiKey`} type={showKey ? "text" : "password"} maxLength={400} required disabled={pending} onChange={(event) => changeField("apiKey", event.target.value)} placeholder="粘贴服务商提供的 API Key" autoComplete="new-password" spellCheck={false} autoCapitalize="none" aria-invalid={Boolean(errors.apiKey)} aria-describedby={`${formId}-key-help${errors.apiKey ? ` ${formId}-key-error` : ""}`} className={cn(inputClass, "pr-12")} />
              <Button type="button" variant="ghost" size="icon-sm" disabled={pending} aria-label={showKey ? "隐藏密钥" : "显示密钥"} aria-pressed={showKey} onClick={() => setShowKey((current) => !current)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xs text-[var(--companion-dim)]">
                {showKey ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
              </Button>
            </div>
            <p id={`${formId}-key-help`} className="text-[11px] leading-6 text-[var(--companion-dim)]">聊天或测试时，密钥会发送到本项目 API，再用于请求所填服务。</p>
            <FieldError id={`${formId}-key-error`} message={errors.apiKey} />
          </div>

          <fieldset disabled={pending}>
            <legend className="mb-2 text-xs font-medium">接口协议</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["chat_completions", "responses"] as const).map((wireApi) => (
                <label key={wireApi} className="relative min-w-0 cursor-pointer">
                  <input type="radio" name={`${formId}-protocol`} value={wireApi} checked={(draft.wireApi ?? "chat_completions") === wireApi} onChange={() => changeField("wireApi", wireApi)} className="peer sr-only" />
                  <span className="flex min-h-11 items-center justify-center rounded-xs border border-[var(--companion-border)] bg-[var(--companion-bg)] px-2 py-2 text-center text-xs leading-5 text-[var(--companion-muted)] peer-checked:border-[var(--companion-accent)] peer-checked:bg-[var(--companion-accent-soft)] peer-checked:text-[var(--companion-accent)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--companion-accent)] peer-disabled:cursor-not-allowed peer-disabled:opacity-50">{protocolLabel(wireApi)}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-6 text-[var(--companion-dim)]">请按服务商文档选择；同一地址不一定支持两种协议。</p>
          </fieldset>

          <details open={advanced} onToggle={(event) => setAdvanced(event.currentTarget.open)} className="border-y border-[var(--companion-border)] py-3">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-xs py-1 text-xs text-[var(--companion-muted)] outline-offset-4 [&::-webkit-details-marker]:hidden"><ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform", advanced && "rotate-180")} />高级设置 <span className="text-[10px] text-[var(--companion-dim)]">选填</span></summary>
            <div className="space-y-4 pt-4">
              <div className="space-y-2">
                <label htmlFor={`${formId}-providerName`} className="text-xs font-medium">服务商名称</label>
                <Input ref={(node) => { fields.current.providerName = node }} id={`${formId}-providerName`} value={draft.providerName ?? ""} maxLength={80} disabled={pending} onChange={(event) => changeField("providerName", event.target.value)} placeholder="仅用于识别，可留空" aria-invalid={Boolean(errors.providerName)} aria-describedby={errors.providerName ? `${formId}-provider-error` : undefined} className={inputClass} />
                <FieldError id={`${formId}-provider-error`} message={errors.providerName} />
              </div>
              {draft.wireApi === "responses" ? (
                <div className="space-y-2">
                  <label htmlFor={`${formId}-reasoning`} className="text-xs font-medium">推理强度</label>
                  <select id={`${formId}-reasoning`} value={draft.reasoningEffort ?? ""} disabled={pending} onChange={(event) => changeField("reasoningEffort", event.target.value ? event.target.value as LocalLlmConfigItem["reasoningEffort"] : undefined)} className="h-11 w-full rounded-xs border border-[var(--companion-border)] bg-[var(--companion-bg)] px-3 text-sm outline-offset-4 disabled:opacity-50">
                    <option value="">不指定，使用服务默认</option>
                    <option value="minimal">最小 · minimal</option>
                    <option value="low">低 · low</option>
                    <option value="medium">中 · medium</option>
                    <option value="high">高 · high</option>
                  </select>
                  <p className="text-[11px] leading-6 text-[var(--companion-dim)]">仅在所选模型支持时使用。切换到 Chat Completions 后不会发送此选项。</p>
                </div>
              ) : null}
            </div>
          </details>

          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0"><label htmlFor={`${formId}-enabled`} className="text-xs font-medium">启用这条连接</label><p className="mt-1 text-[11px] leading-6 text-[var(--companion-dim)]">启用后可设为默认。停用当前默认连接并保存，会回到平台默认。</p></div>
            <Switch id={`${formId}-enabled`} checked={draft.enabled} disabled={pending} onCheckedChange={(enabled) => changeField("enabled", enabled)} className="shrink-0 rounded-xs [&_[data-slot=switch-thumb]]:rounded-xs" />
          </div>

          <section aria-labelledby={`${formId}-test-title`} className="rounded-xs border border-[var(--companion-border)] bg-[var(--companion-bg)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 id={`${formId}-test-title`} className="text-xs font-medium">试一下当前填写的连接</h3>
              <Button type="button" variant="outline" disabled={pending} onClick={() => { if (connectionTest.busy) clearTest(); else void testConnection() }} className="h-9 rounded-xs px-3 text-xs">
                {connectionTest.busy ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <FlaskConical aria-hidden="true" className="size-3.5" />}
                {connectionTest.busy ? "取消测试" : "测试连接"}
              </Button>
            </div>
            <p className="mt-2 text-[11px] leading-6 text-[var(--companion-dim)]">测试会发送一条简短请求，可能产生服务商费用。不会保存草稿或切换默认连接，结果只代表这一次请求。</p>
            {connectionTest.busy ? <p role="status" className="mt-3 text-xs text-[var(--companion-muted)]">正在等待服务响应…</p> : null}
            {result && !connectionTest.busy ? (
              <div role={result.status === "error" ? "alert" : "status"} className={cn("mt-3 flex items-start gap-2 rounded-xs p-3 text-xs leading-6", result.status === "success" ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]")}>
                {result.status === "success" ? <CheckCircle2 aria-hidden="true" className="mt-1 size-3.5 shrink-0" /> : <CircleAlert aria-hidden="true" className="mt-1 size-3.5 shrink-0" />}
                <div className="min-w-0"><p className="break-words [overflow-wrap:anywhere]">{result.message}</p><p className="mt-1 text-[10px] opacity-80">{new Date(result.checkedAtMs).toLocaleString("zh-CN")}{result.latencyMs !== undefined ? ` · ${result.latencyMs} ms` : ""}</p></div>
              </div>
            ) : null}
            {testFailure ? <p role="alert" className="mt-3 text-xs leading-6 text-[var(--companion-danger)]">{testFailure}</p> : null}
          </section>
        </form>

        <div className="shrink-0 border-t border-[var(--companion-border)] bg-[var(--companion-panel)] px-5 py-4 sm:px-6">
          {!discard && feedback ? <p role="alert" className="mb-3 max-h-24 overflow-y-auto rounded-xs bg-[var(--companion-danger-bg)] p-3 text-xs leading-6 text-[var(--companion-danger)] [overflow-wrap:anywhere]">{feedback}</p> : null}
          {!discard ? <p className="mb-3 text-[11px] leading-5 text-[var(--companion-dim)]">「保存并使用」会启用此连接，并从下一条聊天消息起作为默认连接。</p> : null}
          <DialogFooter className="m-0 flex-row flex-wrap justify-end gap-2 rounded-none border-0 bg-transparent p-0">
            {discard ? (
              <>
                <Button ref={continueButton} type="button" variant="ghost" disabled={pending} onClick={() => setDiscard(false)} className="h-10 rounded-xs px-4 text-xs">继续编辑</Button>
                <Button type="button" variant="destructive" disabled={pending} onClick={() => { if (!pending && !savingLock.current) { clearTest(); onClose() } }} className="h-10 rounded-xs px-4 text-xs">放弃并关闭</Button>
              </>
            ) : (
              <>
                <Button type="submit" form={formId} variant="outline" disabled={pending} className="h-10 flex-1 rounded-xs px-4 text-xs sm:flex-none">{saving === "save" ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <Save aria-hidden="true" className="size-3.5" />}{saving === "save" ? "正在保存…" : "保存"}</Button>
                <Button type="button" disabled={pending} onClick={() => { void save(true) }} className="h-10 flex-1 rounded-xs px-4 text-xs sm:flex-none">{saving === "activate" ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <PlugZap aria-hidden="true" className="size-3.5" />}{saving === "activate" ? "正在保存…" : "保存并使用"}</Button>
              </>
            )}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
