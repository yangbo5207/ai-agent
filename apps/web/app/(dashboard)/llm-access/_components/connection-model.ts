import { createDefaultLlmConfigItem, type LocalLlmConfigItem } from "@/auth/local-llm-config"

export type ConnectionField = "name" | "baseURL" | "model" | "apiKey" | "providerName"
export type ConnectionTestResult = {
  requestKey: string
  status: "success" | "error"
  message: string
  checkedAtMs: number
  latencyMs?: number
}

export function createConnectionDraft(): LocalLlmConfigItem {
  return { ...createDefaultLlmConfigItem(), name: "", providerName: "", baseURL: "", model: "" }
}

export function normalizeConnectionDraft(item: LocalLlmConfigItem): LocalLlmConfigItem {
  return {
    ...item,
    name: item.name.trim(),
    providerName: item.providerName?.trim() || "自定义服务",
    baseURL: item.baseURL.trim().replace(/\/+$/, ""),
    model: item.model.trim(),
    apiKey: item.apiKey.trim(),
    wireApi: item.wireApi === "responses" ? "responses" : "chat_completions",
    reasoningEffort: item.wireApi === "responses" ? item.reasoningEffort : undefined,
  }
}

export function validateConnection(item: LocalLlmConfigItem): Partial<Record<ConnectionField, string>> {
  const errors: Partial<Record<ConnectionField, string>> = {}
  if (!item.name.trim() || item.name.trim().length > 80) errors.name = "请填写 1–80 个字符的连接名称。"
  if ((item.providerName?.trim().length ?? 0) > 80) errors.providerName = "服务商名称最多 80 个字符。"
  if (!item.model.trim() || item.model.trim().length > 120) errors.model = "请填写服务商提供的模型 ID，最多 120 个字符。"
  if (!item.apiKey.trim() || item.apiKey.trim().length > 400 || /[\r\n]/.test(item.apiKey)) errors.apiKey = "请填写有效的 API Key，最多 400 个字符，不可包含换行。"
  try {
    const address = item.baseURL.trim()
    const url = new URL(address)
    if (!['http:', 'https:'].includes(url.protocol) || address.length > 300) errors.baseURL = "请填写完整的 HTTP 或 HTTPS 服务地址，最多 300 个字符。"
    else if (url.username || url.password || url.search || url.hash) errors.baseURL = "服务地址不能包含账号、密码、查询参数或锚点；密钥请填入 API Key。"
    else if (/\/(?:chat\/completions|responses)\/*$/.test(url.pathname)) errors.baseURL = "请填写服务根地址，移除末尾的 /chat/completions 或 /responses。"
  } catch { errors.baseURL = "请填写完整的服务根地址，例如 https://example.com/v1。" }
  return errors
}

// Kept only in memory to associate a result with the exact tested credentials.
// Never render this value or use it in URLs, logs, or browser storage keys.
export function connectionRequestKey(item: LocalLlmConfigItem) {
  const config = normalizeConnectionDraft(item)
  return JSON.stringify([config.baseURL, config.model, config.apiKey, config.wireApi, config.reasoningEffort ?? null])
}

export function connectionRevision(item: LocalLlmConfigItem) {
  return JSON.stringify([item.id, item.name, item.providerName, item.enabled, item.updatedAtMs, connectionRequestKey(item)])
}

export function protocolLabel(wireApi: LocalLlmConfigItem["wireApi"]) {
  return wireApi === "responses" ? "Responses" : "Chat Completions"
}

export function summarizeAddress(value: string) {
  try {
    const url = new URL(value)
    if (!["https:", "http:"].includes(url.protocol)) return "请编辑并检查服务地址"
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`
  } catch { return "请编辑并检查服务地址" }
}

const timeFormatter = new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
export function formatConnectionTime(value: number) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "暂无时间记录" : timeFormatter.format(date)
}

export function connectionTestError(error: unknown, item: LocalLlmConfigItem) {
  let message = error instanceof Error && error.message ? error.message : "测试没有完成，请检查地址、密钥、模型和协议后重试。"
  const secret = item.apiKey.trim()
  if (secret) message = message.split(secret).join("[密钥已隐藏]")
  return message.replace(/https?:\/\/[^\s<>"']+/gi, (url) => summarizeAddress(url)).slice(0, 500)
}
