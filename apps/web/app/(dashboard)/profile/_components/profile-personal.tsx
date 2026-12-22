"use client"

import { useId, useRef, useState } from "react"
import { Camera, Check, Copy, ImagePlus, LoaderCircle, Mail, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import type { ProfileEditor } from "./use-profile-editor"

export function ProfilePortrait({ imageUrl, name, className }: { imageUrl: string | null; name: string; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--companion-border)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]", className)}>
      {imageUrl ? <img alt={`${name}的头像`} src={imageUrl} className="size-full object-cover" /> : <span aria-hidden="true">{Array.from(name.trim())[0]?.toLocaleUpperCase() || <UserRound className="size-6" />}</span>}
    </span>
  )
}

export function ProfilePersonal({ editor }: { editor: ProfileEditor }) {
  const { profile } = useWebDashboardContext()
  const fileInput = useRef<HTMLInputElement | null>(null)
  const nameId = useId()
  const emailId = useId()
  const userIdLabel = useId()
  const [copyStatus, setCopyStatus] = useState<"idle" | "copying" | "copied" | "error">("idle")
  const disabled = editor.busy || profile.status !== "active"

  async function copyUserId() {
    if (copyStatus === "copying") return
    setCopyStatus("copying")
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable")
      await navigator.clipboard.writeText(profile.id)
      setCopyStatus("copied")
    } catch {
      setCopyStatus("error")
    }
  }

  return (
    <div className="space-y-5">
      <section aria-labelledby="profile-avatar-title" className="overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] sm:rounded-3xl">
        <div className="flex items-center gap-3 border-b border-[var(--companion-border)] px-5 py-5 sm:px-6">
          <span className="flex size-9 items-center justify-center rounded-xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Camera aria-hidden="true" className="size-4" /></span>
          <div><h2 id="profile-avatar-title" className="text-sm font-medium">你的头像</h2><p className="mt-1 text-xs text-[var(--companion-muted)]">为熟悉的对话，留下自己的模样。</p></div>
        </div>
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
          <div className="relative w-fit shrink-0">
            <ProfilePortrait imageUrl={editor.imageUrl} name={profile.name} className="size-24 text-3xl" />
            {editor.dirtyAvatar ? <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[var(--companion-border)] bg-[var(--companion-elevated)] px-2.5 py-1 text-[10px] text-[var(--companion-accent)]">尚未保存</span> : null}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs leading-6 text-[var(--companion-muted)]">选择图片后可以先预览，满意了再保存。</p>
            <p id="profile-avatar-help" className="mt-1 text-[11px] leading-6 text-[var(--companion-dim)]">支持 JPG、PNG、WebP，大小不超过 2MB。头像以居中裁切的方式显示。</p>
            <input ref={fileInput} aria-label="选择头像文件" className="hidden" type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled}
              onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void editor.chooseAvatar(file) }} />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" className="h-9 rounded-full px-4 text-xs" disabled={disabled} aria-describedby="profile-avatar-help" onClick={() => fileInput.current?.click()}>
                {editor.operation === "avatar-read" ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <ImagePlus aria-hidden="true" className="size-3.5" />}
                {editor.operation === "avatar-read" ? "读取图片…" : editor.dirtyAvatar ? "重新选择" : "选择图片"}
              </Button>
              {editor.dirtyAvatar ? <>
                <Button type="button" className="h-9 rounded-full px-4 text-xs" disabled={disabled} onClick={() => { void editor.saveAvatar() }}>
                  {editor.operation === "avatar-save" ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <Check aria-hidden="true" className="size-3.5" />}
                  {editor.operation === "avatar-save" ? "保存中…" : "保存头像"}
                </Button>
                <Button type="button" variant="ghost" className="h-9 rounded-full px-3 text-xs text-[var(--companion-muted)]" disabled={editor.busy} onClick={editor.cancelAvatar}>取消</Button>
              </> : null}
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="profile-identity-title" className="overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] sm:rounded-3xl">
        <div className="flex items-center gap-3 border-b border-[var(--companion-border)] px-5 py-5 sm:px-6">
          <span className="flex size-9 items-center justify-center rounded-xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><UserRound aria-hidden="true" className="size-4" /></span>
          <div><h2 id="profile-identity-title" className="text-sm font-medium">个人资料</h2><p className="mt-1 text-xs text-[var(--companion-muted)]">你的名字，以及与你的账户关联的信息。</p></div>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); void editor.saveName() }} className="space-y-5 p-5 sm:p-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3"><label htmlFor={nameId} className="text-xs font-medium">显示名称</label>{editor.dirtyName ? <span className="text-[10px] text-[var(--companion-accent)]">未保存</span> : null}</div>
            <Input id={nameId} autoComplete="nickname" value={editor.name} onChange={(event) => editor.changeName(event.target.value)} disabled={disabled} required maxLength={120} aria-describedby={`${nameId}-help`} className="h-11 rounded-xl bg-[var(--companion-bg)] px-3 dark:bg-[var(--companion-bg)]" placeholder="填写你的显示名称" />
            <div className="flex items-start justify-between gap-4 text-[11px] leading-6 text-[var(--companion-dim)]"><p id={`${nameId}-help`}>用于账户展示和发现页的创作者署名。不会改变伙伴的角色设定。</p><span className="shrink-0 tabular-nums">{editor.name.length}/120</span></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" className="h-9 rounded-full px-5 text-xs" disabled={disabled || !editor.dirtyName || !editor.name.trim()}>
              {editor.operation === "name" ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <Check aria-hidden="true" className="size-3.5" />}{editor.operation === "name" ? "保存中…" : "保存名称"}
            </Button>
            {editor.dirtyName ? <Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-xs text-[var(--companion-muted)]" disabled={editor.busy} onClick={editor.resetName}>撤销修改</Button> : <span className="text-[11px] text-[var(--companion-dim)]">名称和头像分别保存</span>}
          </div>
        </form>
        <div className="border-t border-[var(--companion-border)] p-5 sm:p-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <h3 id={userIdLabel} className="text-xs font-medium">用户 ID</h3>
            <Button type="button" variant="outline" disabled={copyStatus === "copying"} onClick={() => { void copyUserId() }} className="h-8 rounded-full px-3 text-[11px]">
              {copyStatus === "copying" ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : copyStatus === "copied" ? <Check aria-hidden="true" className="size-3.5" /> : <Copy aria-hidden="true" className="size-3.5" />}
              {copyStatus === "copying" ? "复制中…" : "复制用户 ID"}
            </Button>
          </div>
          <p tabIndex={0} aria-labelledby={userIdLabel} className="select-all break-all rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] px-3 py-3 font-mono text-xs leading-6 outline-offset-4">{profile.id}</p>
          <p className="mt-2 text-[11px] leading-6 text-[var(--companion-dim)]">将此 ID 提供给管理员，用于查找你的账户并分配套餐。</p>
          {copyStatus === "copied" || copyStatus === "error" ? <p role={copyStatus === "error" ? "alert" : "status"} className={cn("mt-2 text-[11px] leading-6", copyStatus === "error" ? "text-[var(--companion-danger)]" : "text-[var(--companion-accent)]")}>{copyStatus === "copied" ? "用户 ID 已复制。" : "复制失败，请选中上方完整 ID 手动复制。"}</p> : null}
        </div>
        <div className="border-t border-[var(--companion-border)] p-5 sm:p-6">
          <div className="mb-2 flex items-center justify-between gap-3"><label htmlFor={emailId} className="text-xs font-medium">登录邮箱</label><span className="text-[10px] text-[var(--companion-dim)]">仅查看</span></div>
          <div className="relative"><Mail aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--companion-dim)]" /><Input id={emailId} readOnly value={profile.email} className="h-11 rounded-xl bg-[var(--companion-bg)] pl-10 text-[var(--companion-muted)] dark:bg-[var(--companion-bg)]" aria-describedby={`${emailId}-help`} /></div>
          <p id={`${emailId}-help`} className="mt-2 text-[11px] leading-6 text-[var(--companion-dim)]">用于登录与账户识别，目前不支持在此修改。</p>
        </div>
      </section>
      {profile.status !== "active" ? <p role="status" className="text-xs leading-6 text-[var(--companion-danger)]">账户当前不可编辑资料。</p> : null}
    </div>
  )
}
