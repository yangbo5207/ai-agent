"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import {
  CreateMyAgentCompanionRequestSchema,
  GeneratedMyAgentCompanionDraftSchema,
  type CreateMyAgentCompanionRequest,
  type GeneratedMyAgentCompanionDraft,
} from "@repo/contracts"
import { createMyAgentCompanion, generateMyAgentCompanionDraft, getMyAgentInbox, uploadMyAgentCompanionImage } from "@/auth/api"
import { generateImage, isImageGenerationConfigReady } from "@/auth/image-generation"
import {
  createDefaultImageGenerationConfig,
  localImageGenerationConfigChangedEventName,
  readLocalImageGenerationConfig,
} from "@/auth/local-image-generation-config"
import { readEnabledLocalLlmConfig } from "@/auth/local-llm-config"
import { getAgentImageUrl } from "@/lib/avatar-url"
import { useAuthenticatedImage } from "@/lib/use-authenticated-image"
import { saveInboxSelection } from "../../_components/inbox/inbox-selection"
import { createCompanionImageFile, validateCompanionImage } from "./creator-image"
import {
  agentImageGenerationModes,
  creatorFields,
  defaultForm,
  type AgentImageGenerationMode,
  type CreatorFieldErrors,
  type CreatorNotice,
  type CreatorTextField,
} from "./creator-model"

type CreatorDraft = {
  version: 1
  form: CreateMyAgentCompanionRequest
  brief: string
  imagePrompt: string
  imageMode: AgentImageGenerationMode
}
type Operation = { kind: "save" | "upload" | "portrait" | "profile"; userId: string }

const textFields = Object.keys(creatorFields) as CreatorTextField[]
const inboxQueryKey = ["dashboard", "my-agent-inbox"] as const
const draftKey = (userId: string) => `companion:creator-draft:v1:${userId}`
const newDraft = (): CreatorDraft => ({ version: 1, form: { ...defaultForm }, brief: "", imagePrompt: "", imageMode: "fast" })

function hasCreatorContent(draft: CreatorDraft) {
  return textFields.some((key) => draft.form[key] !== defaultForm[key])
    || Boolean(draft.form.imageKey || draft.brief || draft.imagePrompt)
    || draft.form.visibility !== defaultForm.visibility
    || draft.form.status !== defaultForm.status
    || draft.imageMode !== "fast"
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value))
}

function parseStoredDraft(raw: string, userId: string): CreatorDraft | null {
  let value: unknown
  try { value = JSON.parse(raw) } catch { return null }
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.form)) return null
  const next = newDraft()
  for (const key of textFields) {
    const storedField = value.form[key]
    if (typeof storedField === "string") next.form[key] = storedField.slice(0, creatorFields[key].maxLength)
  }
  const imageKey = value.form.imageKey
  next.form.imageKey = typeof imageKey === "string" && imageKey.length <= 300 && imageKey.startsWith(`avatars/agents/${userId}/`) ? imageKey : null
  next.form.visibility = value.form.visibility === "public" ? "public" : "private"
  next.form.status = value.form.status === "published" ? "published" : "draft"
  if (typeof value.brief === "string") next.brief = value.brief.slice(0, 800)
  if (typeof value.imagePrompt === "string") next.imagePrompt = value.imagePrompt.slice(0, 4000)
  next.imageMode = value.imageMode === "precise" ? "precise" : "fast"
  return hasCreatorContent(next) ? next : null
}

function collectFieldErrors(form: CreateMyAgentCompanionRequest, fields: readonly CreatorTextField[]) {
  const result = CreateMyAgentCompanionRequestSchema.safeParse(form)
  const errors: CreatorFieldErrors = {}
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path[0] as CreatorTextField
      if (!fields.includes(key)) continue
      errors[key] = !form[key]?.trim()
        ? `请填写${creatorFields[key].label}。`
        : `${creatorFields[key].label}不能超过 ${creatorFields[key].maxLength} 个字符。`
    }
  }
  return errors
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

export function useCompanionCreator(userId: string) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<CreatorDraft>(newDraft)
  const draftRef = useRef(draft)
  const draftChangedRef = useRef(false)
  const activeUserRef = useRef(userId)
  activeUserRef.current = userId
  const mountedRef = useRef(false)
  const hydratedUserRef = useRef<string | null>(null)
  const completedRef = useRef(false)
  const [hydratedUser, setHydratedUser] = useState<string | null>(null)
  const operationRef = useRef<Operation | null>(null)
  const [operation, setOperation] = useState<Operation | null>(null)
  const [fieldErrors, setFieldErrors] = useState<CreatorFieldErrors>({})
  const [errorMessage, setErrorMessage] = useState("")
  const [draftStatus, setDraftStatus] = useState("正在读取草稿")
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false)
  const [generatedDraft, setGeneratedDraft] = useState<GeneratedMyAgentCompanionDraft | null>(null)
  const [generationNotice, setGenerationNotice] = useState<CreatorNotice | null>(null)
  const [imageNotice, setImageNotice] = useState<CreatorNotice | null>(null)
  const [imageConfig, setImageConfig] = useState(createDefaultImageGenerationConfig)
  const imagePreviewUrl = useAuthenticatedImage(getAgentImageUrl(draft.form.imageKey ?? null)) ?? ""

  function changeDraft(update: (current: CreatorDraft) => CreatorDraft) {
    const next = update(draftRef.current)
    draftChangedRef.current = true
    draftRef.current = next
    setDraft(next)
  }

  useEffect(() => {
    mountedRef.current = true
    completedRef.current = false
    operationRef.current = null
    setOperation(null)
    setFieldErrors({})
    setErrorMessage("")
    setGeneratedDraft(null)
    setGenerationNotice(null)
    setImageNotice(null)
    let restored: CreatorDraft | null = null
    let storageAvailable = true
    try {
      const raw = window.localStorage.getItem(draftKey(userId))
      if (raw) restored = parseStoredDraft(raw, userId)
    } catch {
      storageAvailable = false
    }
    const next = restored ?? newDraft()
    draftChangedRef.current = Boolean(restored)
    draftRef.current = next
    setDraft(next)
    setHasRestoredDraft(Boolean(restored))
    setDraftStatus(storageAvailable ? restored ? "草稿已恢复" : "自动保存在当前浏览器" : "浏览器无法保存草稿，请勿刷新")
    hydratedUserRef.current = userId
    setHydratedUser(userId)

    function flush() {
      if (completedRef.current || !draftChangedRef.current) return
      try {
        window.localStorage.setItem(draftKey(userId), JSON.stringify(draftRef.current))
      } catch {
        // The current form remains usable when browser storage is unavailable.
      }
    }
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") flush()
    }
    window.addEventListener("pagehide", flush)
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      flush()
      mountedRef.current = false
      hydratedUserRef.current = null
      operationRef.current = null
      window.removeEventListener("pagehide", flush)
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [userId])

  useEffect(() => {
    if (hydratedUser !== userId || completedRef.current || !draftChangedRef.current) return
    const timeout = window.setTimeout(() => {
      if (completedRef.current) return
      try {
        window.localStorage.setItem(draftKey(userId), JSON.stringify(draftRef.current))
        setDraftStatus("草稿已保存在当前浏览器")
      } catch {
        setDraftStatus("浏览器无法保存草稿，请勿刷新")
      }
    }, 400)
    return () => window.clearTimeout(timeout)
  }, [draft, hydratedUser, userId])

  useEffect(() => {
    function readConfig() {
      try { setImageConfig(readLocalImageGenerationConfig()) }
      catch { setImageConfig(createDefaultImageGenerationConfig()) }
    }
    readConfig()
    window.addEventListener(localImageGenerationConfigChangedEventName, readConfig)
    window.addEventListener("storage", readConfig)
    return () => {
      window.removeEventListener(localImageGenerationConfigChangedEventName, readConfig)
      window.removeEventListener("storage", readConfig)
    }
  }, [])

  function canEdit() {
    return hydratedUserRef.current === userId && !operationRef.current && !completedRef.current
  }

  function begin(kind: Operation["kind"]) {
    if (!mountedRef.current || !canEdit()) return null
    const next: Operation = { kind, userId }
    operationRef.current = next
    setOperation(next)
    setErrorMessage("")
    return next
  }

  function isCurrent(token: Operation) {
    return mountedRef.current && operationRef.current === token && activeUserRef.current === token.userId
  }

  function finish(token: Operation) {
    if (!isCurrent(token)) return
    operationRef.current = null
    setOperation(null)
  }

  function updateField<K extends keyof CreateMyAgentCompanionRequest>(key: K, value: CreateMyAgentCompanionRequest[K]) {
    if (!canEdit()) return
    changeDraft((current) => ({ ...current, form: { ...current.form, [key]: value } }))
    setFieldErrors((current) => ({ ...current, [key]: undefined }))
    setErrorMessage("")
  }

  function setBrief(value: string) {
    if (!canEdit()) return
    changeDraft((current) => ({ ...current, brief: value.slice(0, 800) }))
    setGenerationNotice(null)
  }

  function setImagePrompt(value: string) {
    if (!canEdit()) return
    changeDraft((current) => ({ ...current, imagePrompt: value.slice(0, 4000) }))
    setImageNotice(null)
  }

  function setImageMode(value: AgentImageGenerationMode) {
    if (canEdit()) changeDraft((current) => ({ ...current, imageMode: value }))
  }

  function validateFields(fields: readonly CreatorTextField[]) {
    const errors = collectFieldErrors(draftRef.current.form, fields)
    setFieldErrors((current) => {
      const next = { ...current }
      for (const field of fields) delete next[field]
      return { ...next, ...errors }
    })
    const valid = Object.keys(errors).length === 0
    setErrorMessage(valid ? "" : "请补充或调整标注的内容后继续。")
    return valid
  }

  async function generateProfile() {
    const token = begin("profile")
    if (!token) return
    setGenerationNotice(null)
    try {
      const brief = draftRef.current.brief.trim()
      const llmConfig = readEnabledLocalLlmConfig()
      const response = await generateMyAgentCompanionDraft({
        ...(brief ? { brief } : {}),
        ...(llmConfig ? { llmConfig } : {}),
      })
      if (!isCurrent(token)) return
      const result = GeneratedMyAgentCompanionDraftSchema.safeParse(response.draft)
      if (!result.success) throw new Error("生成的设定不完整，请重新生成。")
      setGeneratedDraft(result.data)
      setGenerationNotice({ type: "success", text: "设定已生成。确认喜欢这位伙伴后，再将设定应用到表单。" })
    } catch (error) {
      if (isCurrent(token)) setGenerationNotice({ type: "error", text: errorText(error, "生成设定失败，请稍后重试。") })
    } finally {
      finish(token)
    }
  }

  function applyGeneratedDraft() {
    if (!canEdit() || !generatedDraft) return
    const { imagePrompt, ...fields } = generatedDraft
    changeDraft((current) => ({ ...current, form: { ...current.form, ...fields }, imagePrompt }))
    setGeneratedDraft(null)
    setFieldErrors({})
    setErrorMessage("")
    setGenerationNotice({ type: "success", text: "设定已应用，已有形象和可见范围已保留。你可以继续修改细节。" })
  }

  function discardGeneratedDraft() {
    if (!canEdit()) return
    setGeneratedDraft(null)
    setGenerationNotice(null)
  }

  async function applyImage(file: File, token: Operation) {
    await validateCompanionImage(file)
    if (!isCurrent(token)) return
    const uploaded = await uploadMyAgentCompanionImage(file)
    if (!isCurrent(token)) return
    changeDraft((current) => ({ ...current, form: { ...current.form, imageKey: uploaded.key } }))
  }

  async function uploadImage(file: File | null) {
    if (!file) return
    const token = begin("upload")
    if (!token) return
    setImageNotice(null)
    try {
      await applyImage(file, token)
      if (isCurrent(token)) setImageNotice({ type: "success", text: "形象已上传。" })
    } catch (error) {
      if (isCurrent(token)) setImageNotice({ type: "error", text: errorText(error, "上传形象失败，请重新选择图片。") })
    } finally {
      finish(token)
    }
  }

  async function generatePortrait() {
    const token = begin("portrait")
    if (!token) return
    setImageNotice(null)
    try {
      const { imagePrompt, imageMode } = draftRef.current
      if (!imagePrompt.trim()) throw new Error("请先描述伙伴的外貌，或使用当前设定生成形象描述。")
      const config = readLocalImageGenerationConfig()
      setImageConfig(config)
      if (!isImageGenerationConfigReady(config)) throw new Error("请先展开本页的「生图设置」完成并启用配置，也可以直接上传形象。")
      const result = await generateImage(config, imagePrompt.trim(), {
        imageModel: agentImageGenerationModes[imageMode].model,
        size: "1024x1536",
        background: "opaque",
        outputFormat: "jpeg",
      })
      if (!isCurrent(token)) return
      const file = await createCompanionImageFile(result.url)
      await applyImage(file, token)
      if (isCurrent(token)) setImageNotice({ type: "success", text: "形象已生成并应用。" })
    } catch (error) {
      if (isCurrent(token)) setImageNotice({ type: "error", text: errorText(error, "形象生成失败，请稍后重试。") })
    } finally {
      finish(token)
    }
  }

  function removeImage() {
    if (!canEdit()) return
    changeDraft((current) => ({ ...current, form: { ...current.form, imageKey: null } }))
    setImageNotice(null)
  }

  async function submit(status: "draft" | "published") {
    if (!canEdit()) return
    const snapshot = draftRef.current
    const result = CreateMyAgentCompanionRequestSchema.safeParse({ ...snapshot.form, status })
    if (!result.success) {
      setFieldErrors(collectFieldErrors(snapshot.form, textFields))
      setErrorMessage("请补齐并检查标注的内容后再创建伙伴；未完成的内容会自动保存在当前浏览器。")
      return
    }
    const token = begin("save")
    if (!token) return
    setFieldErrors({})
    const submittedDraft = JSON.stringify(snapshot)
    try { window.localStorage.setItem(draftKey(userId), submittedDraft) } catch { /* Storage is optional for submitting. */ }
    try {
      const created = await createMyAgentCompanion(result.data)
      try {
        // A completed request may outlive this page. Only clear the draft it
        // submitted, never a newer edit restored elsewhere in the meantime.
        const stored = window.localStorage.getItem(draftKey(token.userId))
        if (stored === submittedDraft) {
          window.localStorage.removeItem(draftKey(token.userId))
        }
      } catch {
        // Creation succeeded even if browser storage cannot be cleared.
      }
      if (!isCurrent(token)) return
      completedRef.current = true
      setDraftStatus("伙伴已创建")
      await Promise.allSettled([
        queryClient.cancelQueries({ queryKey: inboxQueryKey }),
        queryClient.invalidateQueries({ queryKey: ["conversation-states", userId] }),
        queryClient.invalidateQueries({ queryKey: ["discover"] }),
        queryClient.invalidateQueries({ queryKey: ["companion-library", userId] }),
      ])
      await queryClient.invalidateQueries({ queryKey: inboxQueryKey, refetchType: "none" })
      if (!isCurrent(token)) return
      if (status === "published") {
        try {
          const inbox = await queryClient.fetchQuery({ queryKey: inboxQueryKey, queryFn: getMyAgentInbox, staleTime: 0 })
          if (!inbox.items.some((item) => item.id === created.id)) {
            queryClient.removeQueries({ queryKey: inboxQueryKey, exact: true })
          }
        } catch {
          // The homepage must wait for its next request instead of selecting
          // an old conversation from a list that predates this creation.
          queryClient.removeQueries({ queryKey: inboxQueryKey, exact: true })
        }
        if (!isCurrent(token)) return
        saveInboxSelection(userId, { conversationId: `agent:${created.id}`, filter: "all", archived: false })
        router.push("/")
      } else {
        router.push("/companions")
      }
    } catch (error) {
      if (isCurrent(token)) setErrorMessage(errorText(error, "创建伙伴失败，请稍后重试。草稿已保留。"))
    } finally {
      finish(token)
    }
  }

  return {
    form: draft.form,
    updateField,
    brief: draft.brief,
    setBrief,
    imagePrompt: draft.imagePrompt,
    setImagePrompt,
    imageMode: draft.imageMode,
    setImageMode,
    imageConfigReady: isImageGenerationConfigReady(imageConfig),
    imagePreviewUrl,
    imageNotice,
    generationNotice,
    isSaving: operation?.kind === "save",
    isUploadingImage: operation?.kind === "upload",
    isGeneratingImage: operation?.kind === "portrait",
    isGeneratingProfile: operation?.kind === "profile",
    isBusy: Boolean(operation) || hydratedUser !== userId || completedRef.current,
    fieldErrors,
    errorMessage,
    draftStatus,
    hasRestoredDraft,
    generatedDraft,
    generateProfile,
    applyGeneratedDraft,
    discardGeneratedDraft,
    uploadImage,
    generatePortrait,
    removeImage,
    submit,
    validateFields,
  }
}

export type CompanionCreator = ReturnType<typeof useCompanionCreator>
