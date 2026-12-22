"use client"

import { useEffect, useId, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { UpsertAgentCarePlanRequestSchema, type AgentCarePlan, type AgentCareScene, type UpsertAgentCarePlanRequest } from "@repo/contracts"
import { Clock3, Heart, LoaderCircle, MessageCircle, RotateCcw, Save } from "lucide-react"
import { generateAgentCareEvent, getAgentCareEvents, getAgentCarePlan, updateAgentCarePlan } from "@/auth/api"
import { readClientSession } from "@/auth/client-session"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import styles from "../../../_components/inbox/inbox-theme.module.css"

type CarePanelProps = {
  agentId: string
  userId: string
  sessionId: string
  disabled: boolean
  onStateChange: (state: { dirty: boolean; busy: boolean }) => void
}
type Feedback = { kind: "success" | "error"; message: string }
const scenes: { value: AgentCareScene; label: string; description: string }[] = [
  { value: "morning", label: "早安问候", description: "用轻松的问候开始一天" },
  { value: "night", label: "晚安陪伴", description: "睡前留下一点温柔" },
  { value: "long_absence", label: "久未聊天", description: "为再次见面准备一句关心" },
  { value: "stress_support", label: "压力陪伴", description: "忙碌时也记得照顾自己" },
  { value: "relationship_warmup", label: "关系升温", description: "慢慢靠近，认真表达" },
  { value: "anniversary", label: "特别纪念", description: "记住值得珍惜的时刻" },
]
const fieldClass = "h-11 w-full rounded-xl border-[var(--companion-border)] bg-[var(--companion-bg)] dark:bg-[var(--companion-bg)]"
const menuClass = cn(styles.theme, "dark rounded-xl border border-[var(--companion-border)] bg-[var(--companion-elevated)]")
const dateFormatter = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })

function normalizePlan(plan: AgentCarePlan): UpsertAgentCarePlanRequest {
  return { enabled: plan.enabled, frequency: plan.frequency, preferredTime: plan.preferredTime ?? "", scenes: [...plan.scenes], tone: plan.tone, customPrompt: plan.customPrompt ?? "" }
}

function formatTime(value: number | null) {
  return value === null ? "尚未安排" : dateFormatter.format(new Date(value))
}

export function AgentCarePanel({ agentId, userId, sessionId, disabled, onStateChange }: CarePanelProps) {
  const id = useId()
  const queryClient = useQueryClient()
  const mounted = useRef(false)
  const lock = useRef(false)
  const [savedPlan, setSavedPlan] = useState<AgentCarePlan | null>(null)
  const [form, setForm] = useState<UpsertAgentCarePlanRequest | null>(null)
  const [sendScene, setSendScene] = useState<AgentCareScene>("long_absence")
  const [operation, setOperation] = useState<"save" | "send" | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [feedbackArea, setFeedbackArea] = useState<"plan" | "send">("plan")
  const busy = operation !== null
  const dirty = Boolean(form && savedPlan && JSON.stringify(form) !== JSON.stringify(normalizePlan(savedPlan)))
  const locked = disabled || busy
  const planKey = ["agent-care-plan", userId, sessionId, agentId] as const
  const eventKey = ["agent-care-events", userId, sessionId, agentId] as const

  function sameSession() {
    const session = readClientSession()?.session
    return session?.userId === userId && session.sessionId === sessionId
  }

  function canApply() { return mounted.current && sameSession() }

  const planQuery = useQuery({
    queryKey: planKey,
    queryFn: async () => {
      if (!sameSession()) throw new Error("登录状态已变化，请重新打开伙伴资料。")
      const response = await getAgentCarePlan(agentId)
      if (!sameSession()) throw new Error("登录状态已变化，请重新打开伙伴资料。")
      return response
    },
    staleTime: 30_000,
    retry: 1,
  })
  const eventsQuery = useQuery({
    queryKey: eventKey,
    queryFn: async () => {
      if (!sameSession()) throw new Error("登录状态已变化，请重新打开伙伴资料。")
      const response = await getAgentCareEvents(agentId)
      if (!sameSession()) throw new Error("登录状态已变化，请重新打开伙伴资料。")
      return response
    },
    staleTime: 30_000,
    retry: 1,
  })

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    const plan = planQuery.data?.plan
    if (!plan || dirty || busy || lock.current || savedPlan === plan || !canApply()) return
    setSavedPlan(plan)
    setForm(normalizePlan(plan))
    setSendScene(plan.scenes[0] ?? "long_absence")
  }, [planQuery.data, savedPlan, dirty, busy, userId, sessionId])
  useEffect(() => { onStateChange({ dirty, busy }) }, [dirty, busy, onStateChange])

  function change<K extends keyof UpsertAgentCarePlanRequest>(field: K, value: UpsertAgentCarePlanRequest[K]) {
    if (locked || lock.current || !canApply()) return
    setForm((current) => current ? { ...current, [field]: value } : current)
    setFeedback(null)
  }

  function toggleScene(scene: AgentCareScene) {
    if (!form) return
    const selected = form.scenes.includes(scene)
    if (selected && form.scenes.length === 1) {
      setFeedbackArea("plan")
      setFeedback({ kind: "error", message: "请至少保留一个关怀场景。" })
      return
    }
    change("scenes", selected ? form.scenes.filter((item) => item !== scene) : [...form.scenes, scene])
  }

  function begin(next: "save" | "send") {
    if (disabled || lock.current || !canApply()) return false
    lock.current = true
    setOperation(next)
    setFeedbackArea(next === "send" ? "send" : "plan")
    setFeedback(null)
    return true
  }

  function finish() {
    lock.current = false
    if (canApply()) setOperation(null)
  }

  async function save() {
    if (!form || !dirty || !savedPlan) return
    setFeedbackArea("plan")
    const parsed = UpsertAgentCarePlanRequestSchema.safeParse(form)
    if (!parsed.success) { setFeedback({ kind: "error", message: "请检查关怀场景和设置，自定义内容最多 800 个字符。" }); return }
    if (form.preferredTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.preferredTime)) {
      setFeedback({ kind: "error", message: "请填写有效的计划时间，例如 21:30。" })
      return
    }
    if (!begin("save")) return
    try {
      await queryClient.cancelQueries({ queryKey: planKey })
      if (!canApply()) return
      const response = await updateAgentCarePlan(agentId, parsed.data)
      if (!canApply()) return
      setSavedPlan(response.plan)
      setForm(normalizePlan(response.plan))
      setSendScene(response.plan.scenes[0] ?? "long_absence")
      queryClient.setQueryData(planKey, response)
      setFeedback({ kind: "success", message: "关怀计划已保存。需要现在关心一句时，可以使用下方的发送按钮。" })
    } catch (error) {
      if (canApply()) setFeedback({ kind: "error", message: error instanceof Error ? error.message : "保存失败，修改已保留，请稍后重试。" })
    } finally { finish() }
  }

  async function send() {
    if (!savedPlan || !form || dirty || !savedPlan.scenes.includes(sendScene) || !begin("send")) return
    try {
      const response = await generateAgentCareEvent(agentId, { scene: sendScene })
      if (!canApply()) return
      queryClient.setQueryData<{ items: typeof response.event[] }>(eventKey, (current) => ({ items: [response.event, ...(current?.items ?? []).filter((event) => event.id !== response.event.id)].slice(0, 20) }))
      for (const queryKey of [eventKey, planKey, ["dashboard", "my-agent-inbox"], ["agent-conversation", agentId], ["conversation-states", userId], ["companion-library", userId], ["conversation-search", userId]]) {
        void queryClient.invalidateQueries({ queryKey })
      }
      setFeedback({ kind: "success", message: "一条关怀已加入聊天记录，可以回到聊天查看。" })
    } catch (error) {
      if (canApply()) setFeedback({ kind: "error", message: error instanceof Error ? error.message : "发送结果暂时无法确认，请先查看聊天记录，避免重复发送。" })
    } finally { finish() }
  }

  function reset() {
    if (!savedPlan || locked || lock.current || !canApply()) return
    setForm(normalizePlan(savedPlan))
    setFeedback(null)
  }

  const feedbackNode = feedback ? <p role={feedback.kind === "error" ? "alert" : "status"} className={cn("mt-4 rounded-xl border px-4 py-3 text-xs leading-6", feedback.kind === "error" ? "border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]" : "border-[var(--companion-border)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]")}>{feedback.message}</p> : null

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:p-6" aria-labelledby={`${id}-title`} aria-busy={busy}>
        <div className="flex items-start gap-3">
          <Heart aria-hidden="true" className="mt-1 size-5 shrink-0 text-[var(--companion-accent)]" />
          <div><h2 id={`${id}-title`} className="font-semibold">关怀偏好</h2><p className="mt-1 text-xs leading-6 text-[var(--companion-muted)]">留下你喜欢的关心方式。目前可在下方手动发送；保存计划本身不会发送消息。</p></div>
        </div>
        {!form || !savedPlan ? (
          <div className="mt-5 rounded-xl bg-[var(--companion-bg)] px-4 py-5 text-sm text-[var(--companion-muted)]">
            {planQuery.isError ? <><p role="alert">关怀设置暂时无法加载。为保留原有设置，加载成功后才能编辑。</p><Button type="button" variant="outline" disabled={planQuery.isFetching} onClick={() => { void planQuery.refetch() }} className="mt-3 rounded-full">{planQuery.isFetching ? <LoaderCircle className="size-4 animate-spin" /> : null}重新加载</Button></> : <p role="status" className="flex items-center gap-2"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />正在读取关怀设置…</p>}
          </div>
        ) : (
          <form className="mt-5 space-y-5" onSubmit={(event) => { event.preventDefault(); void save() }}>
            <fieldset disabled={locked} className="space-y-5 disabled:opacity-60">
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] p-4">
                <input type="checkbox" className="size-4 accent-[var(--companion-accent)]" checked={form.enabled} onChange={(event) => change("enabled", event.currentTarget.checked)} />
                <span><span className="block text-sm font-medium">启用关怀计划</span><span className="mt-1 block text-xs leading-5 text-[var(--companion-muted)]">保留计划偏好；关闭后，仍可手动发送关怀。</span></span>
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><label htmlFor={`${id}-frequency`} className="text-xs font-medium">计划频率</label><Select disabled={locked} value={form.frequency} onValueChange={(value) => change("frequency", value as UpsertAgentCarePlanRequest["frequency"])}><SelectTrigger id={`${id}-frequency`} className={fieldClass}><SelectValue /></SelectTrigger><SelectContent className={menuClass}><SelectItem value="daily">每天</SelectItem><SelectItem value="weekly">每周</SelectItem>{savedPlan.frequency === "custom" ? <SelectItem value="custom">自定义（沿用原设置）</SelectItem> : null}</SelectContent></Select>{form.frequency === "custom" ? <p className="text-[11px] leading-5 text-[var(--companion-muted)]">保留之前的自定义设置，本页暂不提供自定义周期编辑。</p> : null}</div>
                <div className="space-y-2"><label htmlFor={`${id}-time`} className="text-xs font-medium">偏好时间</label><Input id={`${id}-time`} type="time" className={fieldClass} value={form.preferredTime ?? ""} onChange={(event) => change("preferredTime", event.currentTarget.value)} /></div>
              </div>
              <fieldset className="space-y-2"><legend className="mb-2 text-xs font-medium">关怀场景 <span className="font-normal text-[var(--companion-dim)]">至少选择一项</span></legend><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{scenes.map((scene) => <button key={scene.value} type="button" aria-pressed={form.scenes.includes(scene.value)} onClick={() => toggleScene(scene.value)} className={cn("rounded-xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed", form.scenes.includes(scene.value) ? "border-[var(--companion-accent)] bg-[var(--companion-accent-soft)]" : "border-[var(--companion-border)] bg-[var(--companion-bg)] hover:bg-[var(--companion-hover)]")}><span className="block text-xs font-medium">{scene.label}</span><span className="mt-1 block text-[11px] leading-5 text-[var(--companion-muted)]">{scene.description}</span></button>)}</div></fieldset>
              <div className="space-y-2"><label htmlFor={`${id}-tone`} className="text-xs font-medium">关心的语气</label><Select disabled={locked} value={form.tone} onValueChange={(value) => change("tone", value as UpsertAgentCarePlanRequest["tone"])}><SelectTrigger id={`${id}-tone`} className={fieldClass}><SelectValue /></SelectTrigger><SelectContent className={menuClass}><SelectItem value="light">轻一点</SelectItem><SelectItem value="gentle">温柔一点</SelectItem><SelectItem value="intimate">亲密一点</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><div className="flex items-center justify-between gap-3"><label htmlFor={`${id}-prompt`} className="text-xs font-medium">自定义关怀内容 <span className="font-normal text-[var(--companion-dim)]">选填</span></label><span className="text-[11px] tabular-nums text-[var(--companion-dim)]">{form.customPrompt?.length ?? 0}/800</span></div><Textarea id={`${id}-prompt`} maxLength={800} value={form.customPrompt ?? ""} onChange={(event) => change("customPrompt", event.currentTarget.value)} placeholder="例如：最近辛苦了，记得先照顾好自己。" aria-describedby={`${id}-prompt-help`} className="min-h-28 resize-y rounded-xl border-[var(--companion-border)] bg-[var(--companion-bg)] text-sm leading-7 dark:bg-[var(--companion-bg)]" /><p id={`${id}-prompt-help`} className="text-[11px] leading-5 text-[var(--companion-muted)]">手动发送时，会将这段内容与所选语气组合；留空则使用场景中的默认问候。</p></div>
            </fieldset>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--companion-border)] pt-4">
              <p className="flex items-center gap-1.5 text-[11px] leading-5 text-[var(--companion-muted)]"><Clock3 aria-hidden="true" className="size-3.5" />已保存的计划时间：{formatTime(savedPlan.nextRunAtMs)}</p>
              <div className="flex items-center gap-2"><Button type="button" variant="ghost" disabled={locked || !dirty} onClick={reset} className="rounded-full"><RotateCcw className="size-4" />重置修改</Button><Button type="submit" disabled={locked || !dirty} className="rounded-full">{operation === "save" ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}保存关怀计划</Button></div>
            </div>
          </form>
        )}
        {feedbackArea === "plan" ? feedbackNode : null}
      </section>

      <section className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:p-6" aria-labelledby={`${id}-send-title`}>
        <h2 id={`${id}-send-title`} className="text-sm font-semibold">现在关心一句</h2>
        <p className="mt-1 text-xs leading-6 text-[var(--companion-muted)]">使用已保存的设置发送一条关怀，会立即加入这个伙伴的聊天记录。</p>
        {dirty ? <p className="mt-3 text-xs leading-6 text-[var(--companion-accent)]">关怀偏好尚未保存。请先保存或重置修改，再发送。</p> : null}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1 space-y-2"><label htmlFor={`${id}-scene`} className="text-xs font-medium">这次的关怀场景</label><Select value={sendScene} disabled={locked || dirty || !savedPlan} onValueChange={(value) => { if (!lock.current) setSendScene(value as AgentCareScene) }}><SelectTrigger id={`${id}-scene`} className={fieldClass}><SelectValue /></SelectTrigger><SelectContent className={menuClass}>{(savedPlan?.scenes ?? ["long_absence"]).map((scene) => <SelectItem key={scene} value={scene}>{scenes.find((item) => item.value === scene)?.label ?? scene}</SelectItem>)}</SelectContent></Select></div>
          <Button type="button" disabled={locked || dirty || !savedPlan} onClick={() => { void send() }} className="h-11 shrink-0 rounded-full px-5">{operation === "send" ? <LoaderCircle className="size-4 animate-spin" /> : <MessageCircle className="size-4" />}发送关怀到聊天</Button>
        </div>
        {feedbackArea === "send" ? feedbackNode : null}
      </section>

      <section className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:p-6" aria-labelledby={`${id}-history-title`}>
        <h2 id={`${id}-history-title`} className="text-sm font-semibold">最近的关怀</h2>
        {eventsQuery.isError ? <div className="mt-3 text-xs leading-6 text-[var(--companion-muted)]"><p role="alert">暂时无法更新关怀记录。</p><Button type="button" variant="ghost" disabled={eventsQuery.isFetching} onClick={() => { void eventsQuery.refetch() }} className="mt-2 rounded-full">重新加载记录</Button></div> : null}
        {eventsQuery.isLoading ? <p role="status" className="mt-4 flex items-center gap-2 text-xs text-[var(--companion-muted)]"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />正在读取记录…</p> : eventsQuery.data?.items.length ? <ol className="mt-4 space-y-3">{eventsQuery.data.items.slice(0, 5).map((event) => <li key={event.id} className="rounded-xl bg-[var(--companion-bg)] px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--companion-dim)]"><span>{scenes.find((scene) => scene.value === event.scene)?.label ?? event.scene}</span><time dateTime={new Date(event.generatedAtMs).toISOString()}>{formatTime(event.generatedAtMs)}</time></div><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--companion-muted)]">{event.message}</p></li>)}</ol> : !eventsQuery.isError ? <p className="mt-3 text-xs leading-6 text-[var(--companion-muted)]">还没有关怀记录。发送后，会在这里和聊天中留下记录。</p> : null}
      </section>
    </div>
  )
}
