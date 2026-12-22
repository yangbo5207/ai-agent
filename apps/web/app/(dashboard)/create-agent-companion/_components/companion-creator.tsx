"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight, Check, ChevronDown, Eye, Heart, LoaderCircle, MessageCircle, Save } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { Button } from "@/components/ui/button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import { DashboardShell } from "../../_components/dashboard-shell"
import { CreatorAssist, CreatorFeedback, CreatorPortrait } from "./creator-assist"
import { CreatorField, CreatorSection, OpeningFields, PersonalityFields } from "./creator-fields"
import { creatorFields, creatorSteps, type CreatorStep, type CreatorTextField } from "./creator-model"
import { CreatorPreview } from "./creator-preview"
import { useCompanionCreator } from "./use-companion-creator"
import { QuickCompanionCreator } from "./quick-companion-creator"

export function CompanionCreator() {
  const { profile } = useWebDashboardContext()
  const [advanced, setAdvanced] = useState(false)
  return advanced ? <CreatorSession key={profile.id} userId={profile.id} /> : <QuickCompanionCreator key={profile.id} onAdvanced={() => setAdvanced(true)} />
}

function CreatorSession({ userId }: { userId: string }) {
  const router = useRouter()
  const creator = useCompanionCreator(userId)
  const [step, setStep] = useState<CreatorStep>(0)
  const [focusField, setFocusField] = useState<CreatorTextField | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stepHeadingRef = useRef<HTMLHeadingElement>(null)
  const allFields = Object.keys(creatorFields) as CreatorTextField[]
  const completed = allFields.filter((key) => creator.form[key].trim() && creator.form[key].length <= creatorFields[key].maxLength).length
  const fieldProps = { form: creator.form, errors: creator.fieldErrors, onChange: creator.updateField }

  useEffect(() => {
    if (!focusField) return
    const frame = requestAnimationFrame(() => {
      const input = document.getElementById(`creator-${focusField}`)
      input?.focus({ preventScroll: true })
      input?.scrollIntoView({ block: "center" })
      setFocusField(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [focusField, step])

  function changeStep(next: CreatorStep) {
    setStep(next)
    scrollRef.current?.scrollTo({ top: 0 })
    requestAnimationFrame(() => stepHeadingRef.current?.focus({ preventScroll: true }))
  }

  function validate(fields: readonly CreatorTextField[]) {
    if (creator.validateFields(fields)) return true
    const first = fields.find((key) => !creator.form[key].trim() || creator.form[key].trim().length > creatorFields[key].maxLength)
    if (first) {
      setStep(creatorFields[first].step)
      setFocusField(first)
    }
    return false
  }

  function nextStep() {
    if (validate(creatorSteps[step].fields) && step < 2) changeStep((step + 1) as CreatorStep)
  }

  function create(status: "draft" | "published") {
    if (validate(allFields)) void creator.submit(status)
  }

  return (
    <DashboardShell appearance="companion" hideHeader title="创建伙伴">
      <header className="flex min-h-[76px] shrink-0 flex-wrap items-center gap-3 border-b border-[var(--companion-border)] bg-[var(--companion-bg)] px-4 py-4 sm:px-7">
        <SidebarTrigger aria-label="收缩或展开导航" className="hidden size-8 rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] lg:flex" />
        <Button type="button" variant="ghost" className="size-9 rounded-full text-[var(--companion-muted)]" aria-label="返回聊天" title="返回聊天" disabled={creator.isBusy} onClick={() => router.push("/")}><ArrowLeft className="size-4" /></Button>
        <div className="min-w-0"><h1 className="text-base font-semibold tracking-wide">创建你的伙伴</h1><p className="mt-1 text-[11px] text-[var(--companion-muted)]">让一个想法，变成日常里的陪伴。</p></div>
        <div className="ml-auto hidden items-center gap-2 text-[11px] text-[var(--companion-dim)] sm:flex" role="status"><Save className="size-3.5" />{creator.draftStatus}</div>
      </header>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <div className="mx-auto w-full max-w-[1160px] px-4 py-6 sm:px-7 sm:py-8 lg:px-10">
          <nav aria-label="创建伙伴的步骤" className="mb-7 grid grid-cols-3 gap-2 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1.5 sm:gap-3">
            {creatorSteps.map((item, index) => {
              const done = item.fields.every((key) => creator.form[key].trim() && creator.form[key].length <= creatorFields[key].maxLength)
              return <button key={item.title} type="button" disabled={creator.isBusy} aria-current={step === index ? "step" : undefined} className={cn("flex min-w-0 items-center justify-center gap-2 rounded-xl px-2 py-3 text-left transition-colors sm:justify-start sm:px-4", step === index ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-elevated)]", "disabled:opacity-60")} onClick={() => changeStep(index as CreatorStep)}>
                <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] sm:size-7", step === index ? "bg-[var(--companion-accent)] text-[var(--companion-accent-strong)]" : "border border-[var(--companion-border)] bg-[var(--companion-bg)]")}>{done && step !== index ? <Check className="size-3.5" /> : `0${index + 1}`}</span>
                <span className="min-w-0"><span className="block text-[11px] font-medium sm:text-xs">{item.title}</span><span className="mt-1 hidden text-[10px] text-[var(--companion-dim)] sm:block">{item.caption}</span></span>
              </button>
            })}
          </nav>
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 ref={stepHeadingRef} tabIndex={-1} className="flex items-center gap-2 text-[11px] tracking-wider text-[var(--companion-muted)] outline-none"><Heart className="size-3.5 text-[var(--companion-accent)]" />{creatorSteps[step].caption}</h2>
            <span className="shrink-0 text-[10px] text-[var(--companion-dim)]">{completed} / {allFields.length} 项已填写</span>
          </div>
          {creator.hasRestoredDraft ? <p className="mb-5 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] px-4 py-3 text-xs leading-5 text-[var(--companion-muted)]">已恢复这台设备上未完成的设定，可以从上次停下的地方继续。</p> : null}
          <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px]">
            <form className="min-w-0 space-y-5" aria-label="伙伴设定" onSubmit={(event) => event.preventDefault()}>
              {step === 0 ? <CreatorAssist creator={creator} /> : null}
              <fieldset className="min-w-0" disabled={creator.isBusy} aria-busy={creator.isBusy}>
                {step === 0 ? <CreatorSection number="01" title="先认识一下 TA" description="一个名字，一点喜好，你们的故事从这里开始。"><div className="space-y-6"><CreatorField {...fieldProps} field="name" multiline={false} /><CreatorField {...fieldProps} field="headline" multiline={false} /><CreatorField {...fieldProps} field="description" /><CreatorPortrait creator={creator} /></div></CreatorSection> : step === 1 ? <PersonalityFields {...fieldProps} /> : <OpeningFields {...fieldProps} />}
              </fieldset>
              <details className="group rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] lg:hidden">
                <summary className="flex cursor-pointer list-none items-center gap-2.5 p-4 text-xs [&::-webkit-details-marker]:hidden"><Eye className="size-4 text-[var(--companion-accent)]" /><span className="flex-1">看看 TA 的样子与第一句问候</span><ChevronDown className="size-4 text-[var(--companion-dim)] group-open:rotate-180" /></summary>
                <div className="border-t border-[var(--companion-border)] p-3"><CreatorPreview compact form={creator.form} imagePreviewUrl={creator.imagePreviewUrl} /></div>
              </details>
            </form>
            <aside className="sticky top-0 hidden min-w-0 lg:block" aria-label="伙伴实时预览"><CreatorPreview form={creator.form} imagePreviewUrl={creator.imagePreviewUrl} /></aside>
          </div>
        </div>
      </div>
      <footer className="shrink-0 border-t border-[var(--companion-border)] bg-[var(--companion-panel)] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-7">
        {creator.errorMessage ? <div className="mx-auto mb-3 w-full max-w-[1080px]"><CreatorFeedback notice={{ type: "error", text: creator.errorMessage }} /></div> : null}
        <div className="mx-auto flex w-full max-w-[1080px] flex-wrap items-center gap-3">
          <div className="mr-auto min-w-0"><p className="text-xs text-[var(--companion-muted)]">{creator.isSaving ? "正在保存伙伴…" : creator.isUploadingImage ? "正在上传形象…" : creator.isGeneratingImage ? "正在绘制形象…" : creator.isGeneratingProfile ? "正在构思角色设定…" : step === 2 ? "准备好和 TA 说声你好了吗？" : `第 ${step + 1} 步，共 3 步`}</p><p className="mt-1 text-[10px] text-[var(--companion-dim)]">{creator.draftStatus}</p></div>
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
            {step > 0 ? <Button type="button" variant="ghost" className="mr-auto h-10 rounded-full px-3 text-[var(--companion-muted)] sm:mr-0" disabled={creator.isBusy} onClick={() => changeStep((step - 1) as CreatorStep)}><ArrowLeft className="size-3.5" />上一步</Button> : null}
            {step === 2 ? <><Button type="button" variant="outline" className="h-10 rounded-full border-[var(--companion-border)] px-4 text-xs" disabled={creator.isBusy} onClick={() => create("draft")}><Save className="size-3.5" />保存为草稿</Button><Button type="button" className="h-10 rounded-full bg-[var(--companion-accent)] px-5 text-xs text-[var(--companion-accent-strong)] hover:bg-[#efc9db]" disabled={creator.isBusy} onClick={() => create("published")}>{creator.isSaving ? <LoaderCircle className="size-4 animate-spin" /> : <MessageCircle className="size-4" />}创建并开始聊天</Button></> : <Button type="button" className="h-10 rounded-full bg-[var(--companion-accent)] px-5 text-xs text-[var(--companion-accent-strong)] hover:bg-[#efc9db]" disabled={creator.isBusy} onClick={nextStep}>下一步：{creatorSteps[step + 1]?.title}<ArrowRight className="size-3.5" /></Button>}
          </div>
        </div>
      </footer>
    </DashboardShell>
  )
}
