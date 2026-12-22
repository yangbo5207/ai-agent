"use client"

import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { UpdateUserProfileRequestSchema } from "@repo/contracts"
import { updateWebUserProfile, uploadWebUserAvatar } from "@/auth/api"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { getAvatarUrl } from "@/lib/avatar-url"
import { useAuthenticatedImage } from "@/lib/use-authenticated-image"

type AvatarDraft = { file: File | null; url: string; savedKey?: string }
type Operation = "name" | "avatar-read" | "avatar-save" | "refresh"
type Feedback = { type: "success" | "error"; text: string }

export function useProfileEditor() {
  const { profile, applyProfile, refreshProfile } = useWebDashboardContext()
  const queryClient = useQueryClient()
  const [name, setName] = useState(profile.name)
  const previousName = useRef(profile.name)
  const [avatar, setAvatar] = useState<AvatarDraft | null>(null)
  const [operation, setOperation] = useState<Operation | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const lock = useRef(false)
  const mounted = useRef(true)
  const latestProfile = useRef(profile)
  latestProfile.current = profile
  const savedAvatarUrl = useAuthenticatedImage(getAvatarUrl(profile.avatarKey))
  const dirtyName = name.trim() !== profile.name.trim()
  const dirtyAvatar = Boolean(avatar?.file)

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    const previous = previousName.current
    setName((current) => current.trim() === previous.trim() ? profile.name : current)
    previousName.current = profile.name
  }, [profile.name])
  useEffect(() => {
    const url = avatar?.url
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [avatar?.url])
  useEffect(() => {
    // Keep the decoded local preview until the saved avatar has also decoded.
    if (avatar?.savedKey === profile.avatarKey && savedAvatarUrl) setAvatar(null)
  }, [avatar?.savedKey, profile.avatarKey, savedAvatarUrl])
  useEffect(() => {
    if (!dirtyName && !dirtyAvatar && !operation) return
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = "" }
    window.addEventListener("beforeunload", warnBeforeLeaving)
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving)
  }, [dirtyName, dirtyAvatar, operation])

  function begin(next: Operation) {
    if (lock.current || !mounted.current) return false
    lock.current = true
    setOperation(next)
    setFeedback(null)
    return true
  }

  function finish() {
    lock.current = false
    if (mounted.current) setOperation(null)
  }

  function fail(error: unknown, fallback: string) {
    if (mounted.current) setFeedback({ type: "error", text: error instanceof Error ? error.message : fallback })
  }

  async function saveName() {
    if (!dirtyName || !begin("name")) return
    try {
      const parsed = UpdateUserProfileRequestSchema.safeParse({ name })
      if (!parsed.success) throw new Error("请输入 1–120 个字符的显示名称。")
      const updated = await updateWebUserProfile(parsed.data)
      if (!mounted.current) return
      applyProfile(updated)
      setName(updated.name)
      previousName.current = updated.name
      void queryClient.invalidateQueries({ queryKey: ["discover"] })
      setFeedback({ type: "success", text: "显示名称已保存，账户菜单与公开署名会同步更新。" })
    } catch (error) { fail(error, "名称保存失败，请稍后重试。") }
    finally { finish() }
  }

  async function chooseAvatar(file: File | undefined) {
    if (!file || !begin("avatar-read")) return
    let url: string | null = null
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("请选择 JPG、PNG 或 WebP 图片。")
      if (!file.size || file.size > 2 * 1024 * 1024) throw new Error("请选择不超过 2MB 的有效图片。")
      url = URL.createObjectURL(file)
      const image = new Image()
      image.src = url
      try { await image.decode() } catch { throw new Error("无法读取这张图片，请换一张试试。") }
      if (!mounted.current) return
      setAvatar({ file, url })
      url = null
    } catch (error) { fail(error, "图片读取失败，请换一张试试。") }
    finally { if (url) URL.revokeObjectURL(url); finish() }
  }

  async function saveAvatar() {
    const draft = avatar
    if (!draft?.file || !begin("avatar-save")) return
    try {
      const uploaded = await uploadWebUserAvatar(draft.file)
      if (!mounted.current) return
      setAvatar({ file: null, url: draft.url, savedKey: uploaded.key })
      applyProfile({ ...latestProfile.current, avatarKey: uploaded.key, updatedAtMs: uploaded.updatedAtMs })
      setFeedback({ type: "success", text: "头像已保存，首页和账户菜单会同步更新。" })
    } catch (error) { fail(error, "头像保存失败，预览已保留，可以重试。") }
    finally { finish() }
  }

  async function refresh() {
    if (!begin("refresh")) return
    try {
      await refreshProfile()
      if (mounted.current) setFeedback({ type: "success", text: "账号资料已刷新。未保存的修改仍然保留。" })
    } catch (error) { fail(error, "资料刷新失败，请稍后重试。") }
    finally { finish() }
  }

  return {
    name, dirtyName, dirtyAvatar, operation, feedback,
    busy: Boolean(operation),
    imageUrl: avatar?.url ?? savedAvatarUrl,
    clearFeedback: () => setFeedback(null),
    changeName(value: string) { if (!lock.current) { setName(value); setFeedback(null) } },
    resetName() { if (!lock.current) { setName(profile.name); setFeedback(null) } },
    cancelAvatar() { if (!lock.current) { setAvatar(null); setFeedback(null) } },
    saveName, chooseAvatar, saveAvatar, refresh,
  }
}

export type ProfileEditor = ReturnType<typeof useProfileEditor>
