"use client"

import { useRef } from "react"
import { Check, ChevronDown, ImagePlus, LoaderCircle, RefreshCw, Sparkles, Trash2, Upload, WandSparkles, X } from "lucide-react"
import { AgentAvatar } from "@/components/agent-avatar"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { BillingActionBar } from "@/components/billing/billing-action-bar"
import { useBillingAction } from "@/components/billing/use-billing-action"
import { cn } from "@/lib/utils"
import { CreatorImageSettings } from "./creator-image-settings"
import { agentImageGenerationModes, buildAgentImageGenerationPrompt, creatorFields, inspirationBriefs, type CreatorNotice, type CreatorTextField } from "./creator-model"
import type { useCompanionCreator } from "./use-companion-creator"

type CreatorController = ReturnType<typeof useCompanionCreator>

export function CreatorFeedback({ notice }: { notice: CreatorNotice | null }) {
  if (!notice) return null
  return <p role={notice.type === "error" ? "alert" : "status"} className={cn("rounded-xl border px-3.5 py-3 text-xs leading-6", notice.type === "error" ? "border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]" : "border-[#51404c] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]")}>{notice.text}</p>
}

export function CreatorAssist({ creator }: { creator: CreatorController }) {
  return (
    <section className="rounded-3xl border border-[#51404c] bg-[linear-gradient(125deg,#2b232d,var(--companion-panel)_75%)] p-5 sm:p-6">
      <div className="flex items-center gap-2"><WandSparkles className="size-4 text-[var(--companion-accent)]" /><h2 className="text-sm font-medium">一个想法，就能开始</h2><span className="ml-auto rounded-full bg-[var(--companion-accent-soft)] px-2.5 py-1 text-[10px] text-[var(--companion-accent)]">AI 灵感助手</span></div>
      <p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">描述你想认识的人，让 AI 帮你起草。也可以直接在下方自己填写。</p>
      <label htmlFor="creator-brief" className="sr-only">描述想创建的伙伴</label>
      <Textarea id="creator-brief" value={creator.brief} maxLength={800} disabled={creator.isBusy} onChange={(event) => creator.setBrief(event.currentTarget.value)} placeholder="例如：一位喜欢旧唱片的深夜电台主播，温柔、有自己的主见，愿意陪我聊聊日常。" className="mt-4 min-h-24 resize-y rounded-2xl border-[var(--companion-border)] bg-[var(--companion-bg)] p-3.5 text-sm leading-6 placeholder:text-[var(--companion-dim)] dark:bg-[var(--companion-bg)] [field-sizing:fixed]" />
      <div className="mt-3 flex flex-wrap gap-2">
        {inspirationBriefs.map((idea) => <button key={idea.label} disabled={creator.isBusy} onClick={() => creator.setBrief(idea.brief)} className="rounded-full border border-[#51404c] px-3 py-1.5 text-[11px] text-[var(--companion-muted)] hover:bg-[var(--companion-accent-soft)] hover:text-[var(--companion-accent)] disabled:opacity-50" type="button">{idea.label}</button>)}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[10px] text-[var(--companion-dim)]">{creator.brief.length} / 800 · 生成后由你确认，不会直接覆盖</span>
        <Button type="button" disabled={creator.isBusy} className="h-9 rounded-full bg-[var(--companion-accent)] px-4 text-[var(--companion-accent-strong)] hover:bg-[#efc9db]" onClick={() => void creator.generateProfile()}>{creator.isGeneratingProfile ? <LoaderCircle className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}{creator.isGeneratingProfile ? "正在构思…" : "帮我构思设定"}</Button>
      </div>
      {creator.generationNotice ? <div className="mt-4"><CreatorFeedback notice={creator.generationNotice} /></div> : null}
      {creator.generatedDraft ? <div className="mt-5 rounded-2xl border border-[#705363] bg-[var(--companion-bg)] p-4 sm:p-5">
        <div className="flex items-center gap-2"><Sparkles className="size-4 text-[var(--companion-accent)]" /><h3 className="text-sm font-medium">这位伙伴，符合你的想象吗？</h3></div>
        <p className="mt-2 text-[11px] leading-5 text-[var(--companion-muted)]">应用后将替换下面的文字设定，已上传的形象和可见性保持原样。</p>
        <dl className="my-4 max-h-80 space-y-4 overflow-y-auto rounded-xl bg-[var(--companion-panel)] p-4 [scrollbar-width:thin]">
          {(Object.keys(creatorFields) as CreatorTextField[]).map((field) => <div key={field}><dt className="text-[10px] text-[var(--companion-accent)]">{creatorFields[field].label}</dt><dd className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-6 text-[var(--companion-fg)]">{creator.generatedDraft?.[field]}</dd></div>)}
        </dl>
        <div className="flex flex-wrap gap-2"><Button type="button" disabled={creator.isBusy} className="h-9 rounded-full px-4" onClick={creator.applyGeneratedDraft}><Check className="size-3.5" />应用这份设定</Button><Button type="button" disabled={creator.isBusy} className="h-9 rounded-full px-4 text-[var(--companion-muted)]" variant="ghost" onClick={creator.discardGeneratedDraft}><X className="size-3.5" />暂不采用</Button></div>
      </div> : null}
    </section>
  )
}

export function CreatorPortrait({ creator }: { creator: CreatorController }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const billing = useBillingAction({ scene: "image", credentialSource: "byok", pending: creator.isGeneratingImage })
  const hasImage = Boolean(creator.form.imageKey)
  const working = creator.isGeneratingImage || creator.isUploadingImage
  return (
    <div className="space-y-4 border-t border-[var(--companion-border)] pt-6">
      <div className="flex items-center gap-2"><h3 className="text-[13px] font-medium">伙伴形象</h3><span className="rounded-full bg-[var(--companion-elevated)] px-2 py-0.5 text-[10px] text-[var(--companion-dim)]">选填</span></div>
      <div className="flex items-center gap-4 sm:gap-5">
        <div className="relative flex h-36 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-bg)]">
          {creator.imagePreviewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={creator.imagePreviewUrl} alt={`${creator.form.name || "伙伴"}的形象`} className="size-full object-cover" />
          ) : hasImage ? <AgentAvatar imageKey={creator.form.imageKey} name={creator.form.name || "伙伴"} className="size-full rounded-none border-0" fallbackClassName="bg-[var(--companion-elevated)] text-[var(--companion-accent)]" /> : <ImagePlus className="size-6 text-[var(--companion-dim)]" />}
          {working ? <span className="absolute inset-0 flex items-center justify-center bg-black/50" role="status" aria-label={creator.isUploadingImage ? "正在上传形象" : "正在生成形象"}><LoaderCircle className="size-5 animate-spin text-[var(--companion-accent)]" /></span> : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs leading-6 text-[var(--companion-muted)]">给 TA 一张熟悉的面孔。<br />没有合适的图片，也可以稍后再添加。</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="secondary" disabled={creator.isBusy} onClick={() => inputRef.current?.click()} className="h-9 rounded-full px-4"><Upload className="size-3.5" />{hasImage ? "更换形象" : "上传图片"}</Button>
            {hasImage ? <Button type="button" variant="ghost" disabled={creator.isBusy} onClick={creator.removeImage} className="size-9 rounded-full text-[var(--companion-dim)]" aria-label="移除伙伴形象" title="移除形象"><Trash2 className="size-3.5" /></Button> : null}
          </div>
          <p className="mt-3 text-[10px] leading-5 text-[var(--companion-dim)]">JPG / PNG / WebP，最大 2MB<br />2:3 竖图，至少 720 × 1080px</p>
        </div>
      </div>
      <input ref={inputRef} aria-label="选择伙伴形象文件" accept="image/jpeg,image/png,image/webp" disabled={creator.isBusy} className="hidden" type="file" onChange={(event) => { const file = event.currentTarget.files?.[0] ?? null; event.currentTarget.value = ""; void creator.uploadImage(file) }} />
      <details className="group rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-bg)]">
        <summary className="flex cursor-pointer list-none items-center gap-2.5 p-4 text-xs [&::-webkit-details-marker]:hidden"><WandSparkles className="size-4 text-[var(--companion-accent)]" /><span className="flex-1">让 AI 画出 TA 的样子</span><ChevronDown className="size-4 text-[var(--companion-dim)] transition-transform group-open:rotate-180" /></summary>
        <div className="space-y-4 border-t border-[var(--companion-border)] p-4">
          {!creator.imageConfigReady ? <p className="text-xs leading-6 text-[var(--companion-muted)]">还未启用生图服务，可在下方展开「生图设置」完成配置，也可以直接上传图片。</p> : null}
          <CreatorImageSettings disabled={creator.isBusy} />
          <fieldset disabled={creator.isBusy}>
            <legend className="mb-2 text-[11px] text-[var(--companion-muted)]">生成偏好</legend>
            <div className="grid grid-cols-2 gap-2">
              {(Object.entries(agentImageGenerationModes) as [keyof typeof agentImageGenerationModes, (typeof agentImageGenerationModes)[keyof typeof agentImageGenerationModes]][]).map(([mode, item]) => <label key={mode} className={cn("flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5", creator.imageMode === mode ? "border-[#705363] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "border-[var(--companion-border)] text-[var(--companion-muted)]")}><input type="radio" name="creator-image-mode" className="size-3.5 accent-[var(--companion-accent)]" checked={creator.imageMode === mode} onChange={() => creator.setImageMode(mode)} /><span className="text-xs">{item.label}<span className="ml-1.5 hidden text-[10px] opacity-70 sm:inline">{item.description}</span></span></label>)}
            </div>
          </fieldset>
          <div className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="creator-image-prompt" className="text-[11px] text-[var(--companion-muted)]">描述外貌、衣着与场景</label><button type="button" disabled={creator.isBusy} className="inline-flex items-center gap-1 text-[10px] text-[var(--companion-accent)] hover:underline disabled:opacity-50" onClick={() => creator.setImagePrompt(buildAgentImageGenerationPrompt(creator.form))}><RefreshCw className="size-3" />从当前设定填入</button></div><Textarea id="creator-image-prompt" value={creator.imagePrompt} onChange={(event) => creator.setImagePrompt(event.currentTarget.value)} maxLength={4000} disabled={creator.isBusy} placeholder="可以先填写伙伴资料，再点击「从当前设定填入」。" className="min-h-32 resize-y rounded-xl border-[var(--companion-border)] bg-[var(--companion-panel)] p-3 text-xs leading-6 dark:bg-[var(--companion-panel)] [field-sizing:fixed]" /></div>
          <BillingActionBar billing={billing} pending={creator.isGeneratingImage} className="text-[var(--companion-muted)]" />
          <Button type="button" disabled={creator.isBusy || !creator.imageConfigReady || !creator.imagePrompt.trim()} onClick={() => void creator.generatePortrait()} className="h-9 rounded-full px-4">{creator.isGeneratingImage ? <LoaderCircle className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}{creator.isGeneratingImage ? "正在生成并上传…" : hasImage ? "重新生成并替换形象" : "生成并使用形象"}</Button>
        </div>
      </details>
      <CreatorFeedback notice={creator.imageNotice} />
    </div>
  )
}
