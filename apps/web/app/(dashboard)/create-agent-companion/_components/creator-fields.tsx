"use client"

import { useEffect, useRef, type ChangeEvent, type ReactNode } from "react"
import { ChevronDown, Globe2, LockKeyhole, Sparkles } from "lucide-react"
import type { CreateMyAgentCompanionRequest } from "@repo/contracts"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { creatorFields, type CreatorFieldErrors, type CreatorTextField } from "./creator-model"

type FieldsProps = {
  form: CreateMyAgentCompanionRequest
  errors: CreatorFieldErrors
  onChange: <K extends keyof CreateMyAgentCompanionRequest>(key: K, value: CreateMyAgentCompanionRequest[K]) => void
}

const inputClassName = "h-11 rounded-xl border-[var(--companion-border)] bg-[var(--companion-bg)] px-3.5 text-[var(--companion-fg)] placeholder:text-[var(--companion-dim)] focus-visible:ring-2 focus-visible:ring-[var(--companion-accent)]/20 dark:bg-[var(--companion-bg)]"

export function CreatorSection({ number, title, description, children }: { number: string; title: string; description: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:p-7">
      <div className="mb-7 flex items-start gap-3">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--companion-accent-soft)] text-[10px] font-medium text-[var(--companion-accent)]">{number}</span>
        <div><h2 className="text-base font-semibold text-[var(--companion-fg)]">{title}</h2><p className="mt-1.5 text-xs leading-6 text-[var(--companion-muted)]">{description}</p></div>
      </div>
      {children}
    </section>
  )
}

export function CreatorField({ field, form, errors, onChange, multiline = true }: FieldsProps & { field: CreatorTextField; multiline?: boolean }) {
  const meta = creatorFields[field]
  const id = `creator-${field}`
  const value = form[field]
  const props = {
    id,
    value,
    maxLength: meta.maxLength,
    placeholder: meta.placeholder,
    "aria-invalid": Boolean(errors[field]),
    "aria-required": true,
    "aria-describedby": `${id}-hint${errors[field] ? ` ${id}-error` : ""}`,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(field, event.currentTarget.value),
  }
  return (
    <div className="grid min-w-0 gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <label className="text-[13px] font-medium text-[var(--companion-fg)]" htmlFor={id}>{meta.label}</label>
        <span className="shrink-0 text-[10px] tabular-nums text-[var(--companion-dim)]">{value.length} / {meta.maxLength}</span>
      </div>
      {multiline ? <Textarea {...props} className={cn(inputClassName, "h-auto min-h-28 resize-y py-3 text-sm leading-7 [field-sizing:fixed]", field === "storyBackground" && "min-h-36")} /> : <Input {...props} className={inputClassName} />}
      <p className="text-[11px] leading-5 text-[var(--companion-dim)]" id={`${id}-hint`}>{meta.hint}</p>
      {errors[field] ? <p className="text-xs text-[var(--companion-danger)]" id={`${id}-error`}>{errors[field]}</p> : null}
    </div>
  )
}

const personalityIdeas = [
  { label: "善于倾听", text: "先认真听完对方的话，再回应感受，不急于下结论。" },
  { label: "有点幽默", text: "偶尔用轻松的幽默调节气氛，但不会拿对方的困扰开玩笑。" },
  { label: "坦率真诚", text: "温和地表达自己的看法，不一味附和，也尊重不同的选择。" },
]

export function PersonalityFields(props: FieldsProps) {
  const advancedRef = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if ((props.errors.tonePrompt || props.errors.guardrailsPrompt) && advancedRef.current) advancedRef.current.open = true
  }, [props.errors.guardrailsPrompt, props.errors.tonePrompt])

  return (
    <CreatorSection number="02" title="让 TA 有自己的个性" description="细小的习惯与经历，会让每一次聊天更像重逢。">
      <div className="space-y-7">
        <div className="space-y-3">
          <CreatorField {...props} field="personalityPrompt" />
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[10px] text-[var(--companion-dim)]">补充一种相处方式</span>
            {personalityIdeas.map((idea) => <button key={idea.label} type="button" disabled={props.form.personalityPrompt.includes(idea.text) || props.form.personalityPrompt.length + idea.text.length + 1 > creatorFields.personalityPrompt.maxLength} className="rounded-full border border-[var(--companion-border)] px-3 py-1.5 text-[11px] text-[var(--companion-muted)] transition-colors hover:border-[var(--companion-accent)] hover:text-[var(--companion-accent)] disabled:opacity-40" onClick={() => props.onChange("personalityPrompt", `${props.form.personalityPrompt.trim()}\n${idea.text}`.trim())}>+ {idea.label}</button>)}
          </div>
        </div>
        <CreatorField {...props} field="storyBackground" />
        <details ref={advancedRef} className="group rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-bg)]">
          <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
            <Sparkles className="size-4 shrink-0 text-[var(--companion-accent)]" />
            <span className="flex-1"><span className="block text-xs font-medium">细调说话风格与边界</span><span className="mt-1 block text-[11px] text-[var(--companion-dim)]">已填入默认设置，展开后可以自由修改</span></span>
            <ChevronDown className="size-4 text-[var(--companion-dim)] transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-6 border-t border-[var(--companion-border)] p-4"><CreatorField {...props} field="tonePrompt" /><CreatorField {...props} field="guardrailsPrompt" /></div>
        </details>
      </div>
    </CreatorSection>
  )
}

export function OpeningFields(props: FieldsProps) {
  return (
    <CreatorSection number="03" title="从一句问候开始" description="想象你们第一次打开聊天，TA 会怎样和你打招呼？">
      <div className="space-y-7">
        <CreatorField {...props} field="openingMessage" />
        <fieldset className="space-y-3">
          <legend className="mb-3 text-[13px] font-medium">谁可以看到这个伙伴</legend>
          {([
            { value: "private", label: "仅自己可见", description: "留一份只属于你的陪伴。", icon: LockKeyhole },
            { value: "public", label: "公开到发现页", description: "发布后公开角色资料与形象，其他人可添加独立副本。你的聊天和记忆始终私密。", icon: Globe2 },
          ] as const).map((item) => {
            const Icon = item.icon
            return <label key={item.value} className={cn("flex cursor-pointer items-center gap-3 rounded-2xl border p-4 transition-colors", props.form.visibility === item.value ? "border-[#705363] bg-[var(--companion-accent-soft)]" : "border-[var(--companion-border)] bg-[var(--companion-bg)] hover:border-[#705363]")}>
              <Icon className="size-4 shrink-0 text-[var(--companion-accent)]" />
              <span className="min-w-0 flex-1"><span className="block text-xs font-medium">{item.label}</span><span className="mt-1 block text-[11px] leading-5 text-[var(--companion-muted)]">{item.description}</span></span>
              <input type="radio" name="creator-visibility" value={item.value} checked={props.form.visibility === item.value} onChange={() => props.onChange("visibility", item.value)} className="size-4 shrink-0 accent-[var(--companion-accent)]" />
            </label>
          })}
        </fieldset>
        <p className="rounded-xl bg-[var(--companion-bg)] px-4 py-3 text-[11px] leading-6 text-[var(--companion-muted)]">创建后仍可以修改资料与形象。准备好就开始聊天，或先保存到「我的伙伴」中继续打磨。</p>
      </div>
    </CreatorSection>
  )
}
