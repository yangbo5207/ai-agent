"use client"

import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  UpdateMyAgentCompanionRequestSchema,
  type MyAgentCompanionDetailResponse,
  type UpdateMyAgentCompanionRequest,
} from "@repo/contracts"
import { getMyAgentCompanionDetail, updateMyAgentCompanion, uploadMyAgentCompanionImage } from "@/auth/api"
import { readClientSession } from "@/auth/client-session"

type Feedback = { type: "success" | "error"; text: string }
type Operation = "upload" | "save"
type ImagePreview = { url: string; key: string }
const fieldLabels: Record<keyof UpdateMyAgentCompanionRequest, string> = {
  name: "伙伴名称", headline: "一句话介绍", description: "角色说明", storyBackground: "故事背景",
  personalityPrompt: "性格与互动方式", tonePrompt: "说话风格", guardrailsPrompt: "相处边界",
  openingMessage: "开场白", imageKey: "伙伴形象", visibility: "可见范围", status: "伙伴状态",
}

function normalize(detail: MyAgentCompanionDetailResponse): UpdateMyAgentCompanionRequest {
  return {
    name: detail.name, headline: detail.headline ?? "", description: detail.description ?? "",
    storyBackground: detail.storyBackground ?? "", personalityPrompt: detail.personalityPrompt ?? "",
    tonePrompt: detail.tonePrompt ?? "", guardrailsPrompt: detail.guardrailsPrompt ?? "",
    openingMessage: detail.openingMessage ?? "", imageKey: detail.imageKey,
    visibility: detail.visibility ?? "private", status: detail.status === "published" ? "published" : "draft",
  }
}

export function useAgentEditor(agentId: string, userId: string, sessionId: string) {
  const queryClient = useQueryClient()
  const queryKey = ["my-agent-detail", agentId, userId, sessionId]
  const [detail, setDetail] = useState<MyAgentCompanionDetailResponse | null>(null)
  const [form, setForm] = useState<UpdateMyAgentCompanionRequest | null>(null)
  const [operation, setOperation] = useState<Operation | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [preview, setPreview] = useState<ImagePreview | null>(null)
  const mounted = useRef(true)
  const lock = useRef(false)
  function sameSession() {
    const session = readClientSession()?.session
    return session?.userId === userId && session.sessionId === sessionId
  }
  function active() { return mounted.current && sameSession() }
  const query = useQuery({
    queryKey,
    async queryFn() {
      if (!sameSession()) throw new Error("登录状态已变化，请重新打开伙伴资料。")
      const response = await getMyAgentCompanionDetail(agentId)
      if (!sameSession()) throw new Error("登录状态已变化，请重新打开伙伴资料。")
      return response
    },
    enabled: Boolean(agentId),
  })
  const archived = detail?.status === "archived" || query.data?.status === "archived"
  const dirty = Boolean(form && detail && JSON.stringify(form) !== JSON.stringify(normalize(detail)))

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    // Refresh saved data (including a restored companion) without replacing a draft.
    const latest = query.data
    if (!latest || dirty || operation || lock.current || detail === latest) return
    setDetail(latest)
    setForm(normalize(latest))
    setPreview((current) => current?.key === latest.imageKey ? current : null)
  }, [query.data, detail, dirty, operation])
  useEffect(() => {
    const url = preview?.url
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [preview?.url])

  function begin(next: Operation) {
    if (lock.current || !active() || !form || archived) return false
    lock.current = true
    setOperation(next)
    setFeedback(null)
    return true
  }
  function finish() {
    lock.current = false
    if (active()) setOperation(null)
  }
  function fail(error: unknown, fallback: string) {
    if (active()) setFeedback({ type: "error", text: error instanceof Error ? error.message : fallback })
  }
  function updateField<K extends keyof UpdateMyAgentCompanionRequest>(key: K, value: UpdateMyAgentCompanionRequest[K]) {
    if (lock.current || archived || !active()) return
    setForm((current) => current ? { ...current, [key]: value } : current)
    setFeedback(null)
  }
  function reset() {
    if (lock.current || !detail || !active()) return
    setForm(normalize(detail))
    setPreview((current) => current?.key === detail.imageKey ? current : null)
    setFeedback(null)
  }

  async function save(): Promise<{ ok: boolean; field?: keyof UpdateMyAgentCompanionRequest }> {
    if (!form || !begin("save")) return { ok: false }
    try {
      const parsed = UpdateMyAgentCompanionRequestSchema.safeParse(form)
      if (!parsed.success) {
        const issue = parsed.error.issues[0]
        const field = issue?.path[0] as keyof UpdateMyAgentCompanionRequest | undefined
        const label = field ? fieldLabels[field] : "伙伴资料"
        const text = issue?.code === "too_big"
          ? `${label}最多可填写 ${issue.maximum} 个字符，请缩短后保存。`
          : `请填写有效的${label}。`
        setFeedback({ type: "error", text })
        return { ok: false, field }
      }
      await queryClient.cancelQueries({ queryKey: ["my-agent-detail", agentId] })
      if (!active()) return { ok: false }
      const updated = await updateMyAgentCompanion(agentId, parsed.data)
      if (!active()) return { ok: false }
      setDetail(updated)
      setForm(normalize(updated))
      setPreview((current) => current?.key === updated.imageKey ? current : null)
      queryClient.setQueryData(queryKey, updated)
      for (const key of [["discover"], ["companion-library", userId], ["dashboard", "my-agent-inbox"], ["agent-conversation", agentId], ["conversation-search", userId]]) {
        void queryClient.invalidateQueries({ queryKey: key })
      }
      setFeedback({ type: "success", text: "伙伴资料已保存。" })
      return { ok: true }
    } catch (error) {
      fail(error, "保存失败，修改已保留，请稍后重试。")
      return { ok: false }
    } finally { finish() }
  }

  async function upload(file: File | undefined) {
    if (!file || !begin("upload")) return
    let url: string | null = null
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("请选择 JPG、PNG 或 WebP 图片。")
      if (!file.size || file.size > 2 * 1024 * 1024) throw new Error("请选择不超过 2MB 的有效图片。")
      url = URL.createObjectURL(file)
      const image = new Image()
      image.src = url
      try { await image.decode() } catch { throw new Error("无法读取这张图片，请换一张试试。") }
      const { naturalWidth: width, naturalHeight: height } = image
      if (width < 720 || height < 1080) throw new Error(`图片至少需要 720 × 1080px，当前为 ${width} × ${height}px。`)
      if (Math.abs(width / height - 2 / 3) > 0.045) throw new Error(`请选择接近 2:3 的竖版图片，当前为 ${width} × ${height}px。`)
      if (!active()) return
      const uploaded = await uploadMyAgentCompanionImage(file)
      if (!active()) return
      setForm((current) => current ? { ...current, imageKey: uploaded.key } : current)
      setPreview({ url, key: uploaded.key })
      url = null
      setFeedback({ type: "success", text: "形象已上传，保存修改后生效。" })
    } catch (error) { fail(error, "上传形象失败，请稍后重试。") }
    finally { if (url) URL.revokeObjectURL(url); finish() }
  }

  return {
    detail, form, dirty, operation, feedback, query, archived,
    busy: Boolean(operation), previewUrl: preview?.url ?? "",
    updateField, reset, save, upload, clearFeedback: () => setFeedback(null),
  }
}

export type AgentEditor = ReturnType<typeof useAgentEditor>
