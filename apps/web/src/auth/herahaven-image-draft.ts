"use client"

export type HeraHavenImageDraft = { prompt: string; autoSubmit: boolean; companionId?: string; companionName?: string }

const draftKey = (ownerId: string) => `herahaven-image-draft:${ownerId}`

export function writeHeraHavenImageDraft(ownerId: string, prompt: string, options: { autoSubmit?: boolean; companionId?: string; companionName?: string } = {}) {
  const draft: HeraHavenImageDraft = { prompt: prompt.trim(), autoSubmit: options.autoSubmit ?? true, companionId: options.companionId, companionName: options.companionName }
  if (!draft.prompt || draft.prompt.length > 10000) throw new Error("请输入不超过 10000 字的提示词。")
  sessionStorage.setItem(draftKey(ownerId), JSON.stringify(draft))
}

export function takeHeraHavenImageDraft(ownerId: string): HeraHavenImageDraft | null {
  try {
    const raw = sessionStorage.getItem(draftKey(ownerId))
    if (!raw) return null
    const draft: unknown = JSON.parse(raw)
    sessionStorage.removeItem(draftKey(ownerId))
    if (!draft || typeof draft !== "object" || !("prompt" in draft) || typeof draft.prompt !== "string" || !draft.prompt.trim() || draft.prompt.length > 10000) return null
    return { prompt: draft.prompt, autoSubmit: "autoSubmit" in draft && draft.autoSubmit === true,
      companionId: "companionId" in draft && typeof draft.companionId === "string" ? draft.companionId.slice(0, 100) : undefined,
      companionName: "companionName" in draft && typeof draft.companionName === "string" ? draft.companionName.slice(0, 120) : undefined }
  } catch { return null }
}
