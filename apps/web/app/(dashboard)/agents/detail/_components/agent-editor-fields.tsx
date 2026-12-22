"use client"

import { useRef, type ChangeEvent } from "react"
import { ChevronDown, ImagePlus, Loader2, LockKeyhole, Globe, MessageCircle } from "lucide-react"
import type { UpdateMyAgentCompanionRequest } from "@repo/contracts"
import { AgentAvatar } from "@/components/agent-avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import type { AgentEditor } from "./use-agent-editor"

export type EditorSection = "profile" | "personality" | "opening" | "care"
type TextField = "name" | "headline" | "description" | "storyBackground" | "personalityPrompt" | "tonePrompt" | "guardrailsPrompt" | "openingMessage"

const fields: Record<TextField, { label: string; section: EditorSection; max: number; help: string; placeholder: string; rows?: number }> = {
  name: { label: "伙伴名字", section: "profile", max: 120, help: "你在对话中会看到的名字。", placeholder: "想怎样称呼这位伙伴？" },
  headline: { label: "一句话介绍", section: "profile", max: 200, help: "用于伙伴卡片，让人一眼了解这个角色。", placeholder: "例如：喜欢听你分享日常的温柔书店店主" },
  description: { label: "角色介绍", section: "profile", max: 1200, help: "介绍身份、爱好，以及你们之间的关系。", placeholder: "这个角色是谁？有哪些值得被了解的特点？", rows: 4 },
  storyBackground: { label: "故事背景", section: "personality", max: 2400, help: "写下经历与生活背景，为交流提供稳定的上下文。", placeholder: "来自哪里，经历过什么，又是怎样与你相识的？", rows: 5 },
  personalityPrompt: { label: "性格与互动方式", section: "personality", max: 1600, help: "用具体行为描述性格，比堆叠形容词更清晰。", placeholder: "例如：善于倾听，先回应情绪，再询问你是否需要建议。", rows: 4 },
  tonePrompt: { label: "说话方式", section: "personality", max: 1200, help: "描述措辞、回复长短，以及希望保留的表达习惯。", placeholder: "例如：语气自然温柔，回复简洁，偶尔带一点轻松的幽默。", rows: 3 },
  guardrailsPrompt: { label: "相处边界", section: "personality", max: 1200, help: "说明不希望出现的行为，以及需要尊重的界限。", placeholder: "例如：尊重独处的需要，不强迫分享隐私，不编造共同经历。", rows: 3 },
  openingMessage: { label: "第一句问候", section: "opening", max: 800, help: "用角色自己的口吻开启交流，也为后续对话建立语气。", placeholder: "写下这位伙伴想对你说的第一句话…", rows: 6 },
}

export function sectionForField(field: keyof UpdateMyAgentCompanionRequest): EditorSection {
  return field in fields ? fields[field as TextField].section : "profile"
}

export function AgentPortrait({ editor, className }: { editor: AgentEditor; className: string }) {
  const name = editor.form?.name || "伙伴"
  return editor.previewUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={editor.previewUrl} alt={`${name}的形象预览`} className={cn("shrink-0 object-cover", className)} />
  ) : <AgentAvatar imageKey={editor.form?.imageKey} name={name} className={cn("border-[var(--companion-border)] bg-[var(--companion-elevated)]", className)} fallbackClassName="bg-[var(--companion-elevated)] text-[var(--companion-accent)]" />
}

export function AgentEditorFields({ editor, section, invalidField, onFieldChange }: {
  editor: AgentEditor
  section: EditorSection
  invalidField: keyof UpdateMyAgentCompanionRequest | null
  onFieldChange: () => void
}) {
  const imageInput = useRef<HTMLInputElement>(null)
  const form = editor.form
  if (!form) return null

  function textField(key: TextField) {
    const config = fields[key]
    const value = form![key]
    const props = {
      id: `agent-field-${key}`, name: key, value, required: true, maxLength: config.max,
      "aria-invalid": invalidField === key,
      "aria-describedby": `agent-help-${key}`,
      placeholder: config.placeholder,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { editor.updateField(key, event.target.value); onFieldChange() },
      className: "rounded-xl border-[var(--companion-border)] bg-[var(--companion-bg)] px-3.5 text-sm leading-7 shadow-none placeholder:text-[var(--companion-dim)] focus-visible:border-[var(--companion-accent)] focus-visible:ring-[var(--companion-accent)]/20",
    }
    return <div key={key} className="space-y-2.5">
      <div className="flex items-center justify-between gap-3"><label htmlFor={props.id} className="text-sm font-medium">{config.label}<span aria-hidden="true" className="ml-1 text-[var(--companion-dim)]">*</span></label><span className="shrink-0 text-[10px] tabular-nums text-[var(--companion-dim)]">{value.length} / {config.max}</span></div>
      {config.rows ? <Textarea {...props} rows={config.rows} className={cn(props.className, "field-sizing-fixed resize-y py-3")} /> : <Input {...props} className={cn(props.className, "h-11")} />}
      <p id={`agent-help-${key}`} className={cn("text-xs leading-6", invalidField === key ? "text-[var(--companion-danger)]" : "text-[var(--companion-muted)]")}>{invalidField === key ? `请填写${config.label}，最多 ${config.max} 个字符。` : config.help}</p>
    </div>
  }

  return <fieldset disabled={editor.busy || editor.archived} className="min-w-0 space-y-5">
    <div id="agent-panel-profile" hidden={section !== "profile"} className="space-y-5">
      <section className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:p-7">
        <h2 className="text-lg font-medium">资料与形象</h2>
        <p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">从名字到模样，保留你熟悉的那个伙伴。标有 * 的内容均为必填。</p>
        <div className="my-7 flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <AgentPortrait editor={editor} className="aspect-[2/3] w-36 rounded-xl sm:w-40" />
          <div className="min-w-0 space-y-3">
            <h3 className="text-sm font-medium">伙伴形象</h3>
            <p className="max-w-xs text-xs leading-6 text-[var(--companion-muted)]">使用 2:3 竖图，至少 720 × 1080 像素。<br />支持 JPG、PNG、WebP，文件不超过 2MB。</p>
            <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" aria-label="上传伙伴形象" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void editor.upload(file) }} />
            <Button type="button" variant="outline" className="rounded-full border-[var(--companion-border)] bg-transparent text-xs" onClick={() => imageInput.current?.click()} disabled={editor.busy || editor.archived}>{editor.operation === "upload" ? <Loader2 aria-hidden="true" className="size-3.5 animate-spin" /> : <ImagePlus aria-hidden="true" className="size-3.5" />}{editor.operation === "upload" ? "正在上传…" : "更换形象"}</Button>
            <p className="text-[11px] leading-6 text-[var(--companion-dim)]">更换后点击「保存伙伴」，形象才会更新。</p>
          </div>
        </div>
        <div className="space-y-6 border-t border-[var(--companion-border)] pt-6">{textField("name")}{textField("headline")}{textField("description")}</div>
      </section>
      <details className="group rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)]">
        <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl p-5 outline-offset-2 sm:px-7 [&::-webkit-details-marker]:hidden">
          <LockKeyhole aria-hidden="true" className="size-4 text-[var(--companion-accent)]" /><span className="flex-1 text-sm font-medium">状态与可见范围</span><span className="text-[11px] text-[var(--companion-muted)]">{editor.archived ? "已归档" : form.status === "published" ? "可聊天" : "草稿"} · {form.visibility === "public" ? "公开" : "仅自己"}</span><ChevronDown aria-hidden="true" className="size-4 text-[var(--companion-dim)] transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-6 border-t border-[var(--companion-border)] p-5 sm:p-7">
          {editor.archived ? <p className="text-xs leading-6 text-[var(--companion-muted)]">当前状态：已归档。恢复伙伴后才能调整状态。</p> : null}
          <fieldset hidden={editor.archived}><legend className="mb-3 text-sm font-medium">伙伴状态</legend><div className="grid gap-3 sm:grid-cols-2">
            {([{ value: "draft", label: "保留为草稿", help: "继续打磨设定，暂不开启聊天。" }, { value: "published", label: "可以开始聊天", help: "设定就绪，可在首页继续交流。" }] as const).map((item) => <label key={item.value} className="cursor-pointer"><input type="radio" name="agent-status" value={item.value} checked={form.status === item.value} onChange={() => { editor.updateField("status", item.value); onFieldChange() }} className="peer sr-only" /><span className="block h-full rounded-xl border border-[var(--companion-border)] p-4 peer-checked:border-[var(--companion-accent)] peer-checked:bg-[var(--companion-accent-soft)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--companion-accent)]"><span className="text-xs font-medium">{item.label}</span><span className="mt-2 block text-[11px] leading-6 text-[var(--companion-muted)]">{item.help}</span></span></label>)}
          </div></fieldset>
          <fieldset><legend className="mb-3 text-sm font-medium">谁可以发现这个伙伴</legend><div className="grid gap-3 sm:grid-cols-2">
            {([{ value: "private", label: "仅自己", icon: LockKeyhole, help: "保留在你的私人伙伴空间。" }, { value: "public", label: "公开到发现页", icon: Globe, help: "状态设为可聊天后，可被其他用户发现。" }] as const).map((item) => <label key={item.value} className="cursor-pointer"><input type="radio" name="agent-visibility" value={item.value} checked={form.visibility === item.value} onChange={() => { editor.updateField("visibility", item.value); onFieldChange() }} className="peer sr-only" /><span className="block h-full rounded-xl border border-[var(--companion-border)] p-4 peer-checked:border-[var(--companion-accent)] peer-checked:bg-[var(--companion-accent-soft)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--companion-accent)]"><span className="flex items-center gap-2 text-xs font-medium"><item.icon aria-hidden="true" className="size-3.5" />{item.label}</span><span className="mt-2 block text-[11px] leading-6 text-[var(--companion-muted)]">{item.help}</span></span></label>)}
          </div></fieldset>
          <p className="text-xs leading-6 text-[var(--companion-muted)]">状态和可见范围在保存后生效。公开发布需套餐支持，请确认角色介绍和形象适合公开展示。</p>
        </div>
      </details>
    </div>

    <section id="agent-panel-personality" hidden={section !== "personality"} className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:p-7">
      <h2 className="text-lg font-medium">性格与故事</h2><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">写具体的经历和互动习惯，让每次交流更贴近你心中的角色。</p>
      <div className="mt-7 space-y-7">{textField("storyBackground")}{textField("personalityPrompt")}{textField("tonePrompt")}{textField("guardrailsPrompt")}</div>
    </section>

    <div id="agent-panel-opening" hidden={section !== "opening"} className="space-y-5">
      <section className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:p-7">
        <h2 className="text-lg font-medium">开场白</h2><p className="mb-7 mt-2 text-xs leading-6 text-[var(--companion-muted)]">好的问候带着角色的个性，也给对方留下自然接话的空间。</p>{textField("openingMessage")}
        <div className="mt-7 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] p-4 sm:p-5">
          <p className="mb-5 flex items-center gap-2 text-[11px] text-[var(--companion-dim)]"><MessageCircle aria-hidden="true" className="size-3.5" />开场白预览 · 不会发送消息</p>
          <div className="flex items-start gap-3"><AgentPortrait editor={editor} className="size-10 rounded-full" /><div className="min-w-0 flex-1"><p className="mb-2 text-xs text-[var(--companion-muted)]">{form.name.trim() || "你的伙伴"}</p><p className="whitespace-pre-wrap break-words rounded-2xl rounded-tl-sm bg-[var(--companion-elevated)] px-4 py-3 text-sm leading-7 [overflow-wrap:anywhere]">{form.openingMessage.trim() || "写下一句问候，这里会实时呈现。"}</p></div></div>
        </div>
        <p className="mt-4 text-[11px] leading-6 text-[var(--companion-dim)]">这里展示当前编辑的文案。保存后不会改写已有聊天消息。</p>
      </section>
      <details className="group rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl p-5 text-sm font-medium outline-offset-2 sm:px-7 [&::-webkit-details-marker]:hidden">查看完整人设摘要<ChevronDown aria-hidden="true" className="size-4 text-[var(--companion-dim)] transition-transform group-open:rotate-180" /></summary>
        <div className="border-t border-[var(--companion-border)] p-5 sm:p-7"><p className="mb-5 text-xs leading-6 text-[var(--companion-muted)]">汇总当前编辑内容，方便检查设定是否一致。此处不是模型的完整系统提示词。</p><dl className="space-y-5">{(Object.keys(fields) as TextField[]).map((key) => <div key={key}><dt className="mb-1 text-xs font-medium text-[var(--companion-accent)]">{fields[key].label}</dt><dd className="whitespace-pre-wrap break-words text-sm leading-7 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{form[key].trim() || "尚未填写"}</dd></div>)}</dl></div>
      </details>
    </div>
  </fieldset>
}
