"use client"

import { useCallback, useEffect, useId, useRef, useState } from "react"
import { ChevronDown, Settings2 } from "lucide-react"
import { isImageGenerationConfigReady } from "@/auth/image-generation"
import {
  createDefaultImageGenerationConfig,
  normalizeLocalImageGenerationConfig,
  readLocalImageGenerationConfig,
  saveLocalImageGenerationConfig,
  type LocalImageGenerationConfig,
} from "@/auth/local-image-generation-config"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type EditableConfig = Pick<LocalImageGenerationConfig, "enabled" | "baseURL" | "model" | "apiKey" | "providerApi" | "actorAuthorization">
type SettingsNotice = { type: "success" | "error"; text: string } | null
const inputClassName = "h-10 rounded-xl border-[var(--companion-border)] bg-[var(--companion-bg)] text-sm text-[var(--companion-fg)] placeholder:text-[var(--companion-dim)] focus-visible:ring-[var(--companion-accent)]/25 dark:bg-[var(--companion-bg)]"

export function CreatorImageSettings({ disabled = false }: { disabled?: boolean }) {
  const id = useId()
  const [config, setConfig] = useState(createDefaultImageGenerationConfig)
  const [loaded, setLoaded] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [notice, setNotice] = useState<SettingsNotice>(null)
  const editsRef = useRef<Partial<EditableConfig>>({})

  const loadConfig = useCallback(() => {
    try {
      setConfig(readLocalImageGenerationConfig())
      editsRef.current = {}
      setDirty(false)
      setLoaded(true)
      setNotice(null)
    } catch {
      setLoaded(false)
      setNotice({ type: "error", text: "无法读取浏览器中的生图设置，请允许本地存储后重试。" })
    }
  }, [])

  useEffect(() => { loadConfig() }, [loadConfig])

  function updateConfig<K extends keyof EditableConfig>(key: K, value: EditableConfig[K]) {
    editsRef.current = { ...editsRef.current, [key]: value }
    setConfig((current) => ({ ...current, [key]: value }))
    setDirty(true)
    setNotice(null)
  }

  function saveConfig() {
    if (!loaded || disabled) return
    try {
      // Merge only edited fields so other image settings retain their latest values.
      const candidate = { ...readLocalImageGenerationConfig(), ...editsRef.current }
      if (candidate.enabled && (!candidate.baseURL.trim() || !candidate.model.trim() || !candidate.apiKey.trim())) {
        setNotice({ type: "error", text: "启用生图前，请填写服务地址、模型名称和 API 密钥。" })
        return
      }
      if (candidate.baseURL.trim()) {
        try {
          const url = new URL(candidate.baseURL.trim())
          if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error()
        } catch {
          setNotice({ type: "error", text: "服务地址需为有效的 http 或 https 地址；认证信息请填写在密钥字段。" })
          return
        }
      }
      const normalized = normalizeLocalImageGenerationConfig(candidate)
      if (normalized.enabled && !isImageGenerationConfigReady(normalized)) {
        setNotice({ type: "error", text: "生图设置尚未填写完整，请检查服务地址、模型和密钥。" })
        return
      }
      saveLocalImageGenerationConfig(normalized)
      setConfig(normalized)
      editsRef.current = {}
      setDirty(false)
      setNotice({ type: "success", text: normalized.enabled ? "生图设置已保存到当前浏览器。" : "已停用角色形象生图，仍可上传自己的图片。" })
    } catch {
      setNotice({ type: "error", text: "设置未能保存，请检查浏览器是否允许本地存储后重试。" })
    }
  }

  const status = !loaded ? "" : dirty ? "未保存" : !config.enabled ? "已停用" : isImageGenerationConfigReady(config) ? "已配置" : "待配置"

  return (
    <details className="group/settings rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-bg)]">
      <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-2xl px-4 py-3 text-xs text-[var(--companion-muted)] outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--companion-accent)] [&::-webkit-details-marker]:hidden">
        <Settings2 aria-hidden="true" className="size-3.5 text-[var(--companion-accent)]" /><span className="flex-1 font-medium">生图设置</span><span className="text-[10px] text-[var(--companion-dim)]">{status}</span><ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-open/settings:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-[var(--companion-border)] p-4">
        <p className="text-[11px] leading-6 text-[var(--companion-dim)]">用于生成伙伴形象。设置保存在当前浏览器，不会写入伙伴资料。</p>
        <fieldset disabled={disabled || !loaded} className="min-w-0 space-y-4 disabled:opacity-60">
          <legend className="sr-only">角色形象生图连接设置</legend>
          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--companion-fg)]"><input type="checkbox" checked={config.enabled} onChange={(event) => updateConfig("enabled", event.currentTarget.checked)} className="size-4 accent-[var(--companion-accent)]" />启用 AI 生图</label>
          <div className="space-y-2"><label htmlFor={`${id}-url`} className="block text-xs text-[var(--companion-muted)]">服务地址</label><Input id={`${id}-url`} inputMode="url" value={config.baseURL} onChange={(event) => updateConfig("baseURL", event.currentTarget.value)} placeholder="https://api.example.com/v1" autoComplete="off" autoCapitalize="none" spellCheck={false} className={inputClassName} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-2"><label htmlFor={`${id}-model`} className="block text-xs text-[var(--companion-muted)]">模型名称</label><Input id={`${id}-model`} value={config.model} onChange={(event) => updateConfig("model", event.currentTarget.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} className={inputClassName} /></div>
            <div className="min-w-0 space-y-2"><label htmlFor={`${id}-api`} className="block text-xs text-[var(--companion-muted)]">接口类型</label><select id={`${id}-api`} value={config.providerApi} onChange={(event) => updateConfig("providerApi", event.currentTarget.value === "responses" ? "responses" : "images_generations")} className={`${inputClassName} w-full border px-3 outline-none focus-visible:ring-2 disabled:cursor-not-allowed`}><option value="images_generations">Images Generations</option><option value="responses">Responses</option></select></div>
          </div>
          <p className="text-[11px] leading-5 text-[var(--companion-dim)]">保存时会根据服务商和模型适配接口类型；原有尺寸、质量等参数会保留。</p>
          <div className="space-y-2"><label htmlFor={`${id}-key`} className="block text-xs text-[var(--companion-muted)]">API 密钥</label><Input id={`${id}-key`} type="password" value={config.apiKey} onChange={(event) => updateConfig("apiKey", event.currentTarget.value)} placeholder="输入服务商提供的 API Key" autoComplete="new-password" spellCheck={false} className={inputClassName} /></div>
          <details className="group/advanced">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded text-[11px] text-[var(--companion-muted)] outline-offset-4 focus-visible:outline-2 [&::-webkit-details-marker]:hidden">高级认证设置<ChevronDown aria-hidden="true" className="size-3 transition-transform group-open/advanced:rotate-180" /></summary>
            <div className="mt-3 space-y-2"><label htmlFor={`${id}-actor`} className="block text-xs text-[var(--companion-muted)]">Actor Authorization（可选）</label><Input id={`${id}-actor`} type="password" value={config.actorAuthorization} onChange={(event) => updateConfig("actorAuthorization", event.currentTarget.value)} autoComplete="new-password" spellCheck={false} className={inputClassName} /></div>
          </details>
          <Button type="button" variant="outline" onClick={saveConfig} className="h-9 rounded-full border-[var(--companion-border)] bg-[var(--companion-panel)] text-xs text-[var(--companion-fg)] hover:bg-[var(--companion-hover)]">保存生图设置</Button>
        </fieldset>
        {notice ? <p role={notice.type === "error" ? "alert" : "status"} className={`text-xs leading-6 ${notice.type === "error" ? "text-[var(--companion-danger)]" : "text-[var(--companion-accent)]"}`}>{notice.text}</p> : null}
        {!loaded && notice?.type === "error" ? <Button type="button" variant="ghost" disabled={disabled} onClick={loadConfig} className="h-8 rounded-full text-xs text-[var(--companion-muted)]">重新读取设置</Button> : null}
      </div>
    </details>
  )
}
