"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { localLlmConfigChangedEventName, readLocalLlmConfigStore, saveLocalLlmConfigStore, type LocalLlmConfigItem, type LocalLlmConfigStore } from "@/auth/local-llm-config"
import { connectionRevision, normalizeConnectionDraft, validateConnection } from "./connection-model"

function activeId(store: LocalLlmConfigStore) {
  return store.items.find((item) => item.enabled && item.id === store.selectedConfigId)?.id ?? null
}

function storeRevision(store: LocalLlmConfigStore) {
  return JSON.stringify([store.selectedConfigId, store.items.map(connectionRevision)])
}

export function useConnections() {
  const [store, setStore] = useState<LocalLlmConfigStore | null>(null)
  const [storageError, setStorageError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const writing = useRef(false)

  const reload = useCallback(() => {
    try { setStore(readLocalLlmConfigStore()); setStorageError(null) }
    catch { setStorageError("暂时无法读取浏览器中的连接。请允许此站点使用本地存储后重试。") }
  }, [])

  useEffect(() => {
    reload()
    window.addEventListener(localLlmConfigChangedEventName, reload)
    window.addEventListener("storage", reload)
    return () => { window.removeEventListener(localLlmConfigChangedEventName, reload); window.removeEventListener("storage", reload) }
  }, [reload])

  function clearFeedback() { setError(null); setNotice(null) }

  function change(update: (current: LocalLlmConfigStore) => { next: LocalLlmConfigStore; message: string }) {
    if (writing.current) return false
    writing.current = true
    clearFeedback()
    try {
      const current = readLocalLlmConfigStore()
      const { next, message } = update(current)
      saveLocalLlmConfigStore(next)
      setStore(readLocalLlmConfigStore())
      setStorageError(null)
      setNotice(message)
      return true
    } catch (cause) {
      setError(cause instanceof Error && /[\u4e00-\u9fff]/.test(cause.message) ? cause.message : "连接设置未能保存。请检查浏览器是否允许本地存储，然后重试。")
      reload()
      return false
    } finally { writing.current = false }
  }

  function requireUnchanged(current: LocalLlmConfigStore, original: LocalLlmConfigItem) {
    const item = current.items.find((entry) => entry.id === original.id)
    if (!item || connectionRevision(item) !== connectionRevision(original)) throw new Error("这条连接已在其他页面修改或移除。请关闭当前窗口，重新打开最新配置后再操作。")
    return item
  }

  function saveDraft(draft: LocalLlmConfigItem, original: LocalLlmConfigItem | null, activate: boolean) {
    return change((current) => {
      const normalized = normalizeConnectionDraft(draft)
      const errors = validateConnection(normalized)
      const firstError = Object.values(errors)[0]
      if (firstError) throw new Error(firstError)
      if (original) requireUnchanged(current, original)
      else if (current.items.some((item) => item.id === draft.id)) throw new Error("这条连接已保存，请关闭窗口后从列表重新打开。")
      const item = { ...normalized, enabled: activate ? true : normalized.enabled, updatedAtMs: Date.now() }
      const items = original ? current.items.map((entry) => entry.id === item.id ? item : entry) : [item, ...current.items]
      const selected = activeId(current)
      const selectedConfigId = activate ? item.id : selected === item.id && !item.enabled ? null : selected
      return { next: { items, selectedConfigId }, message: activate ? `「${item.name}」已保存并设为默认，下一条聊天消息开始使用。` : `「${item.name}」已保存。${selectedConfigId === item.id ? "当前默认连接的修改将在下一条消息生效。" : selected === item.id && !item.enabled ? "此连接已停用，已切回平台默认。" : "默认聊天连接未改变。"}` }
    })
  }

  function choose(id: string | null) {
    return change((current) => {
      const item = id ? current.items.find((entry) => entry.id === id && entry.enabled) : null
      if (id && !item) throw new Error("这条连接已停用或移除，请选择其他连接。")
      return { next: { ...current, selectedConfigId: id }, message: item ? `已使用「${item.name}」，下一条单聊或群聊消息开始生效。` : "已切回平台默认，下一条聊天消息开始生效。" }
    })
  }

  function toggle(original: LocalLlmConfigItem) {
    return change((current) => {
      const item = requireUnchanged(current, original)
      const selected = activeId(current)
      const enabled = !item.enabled
      const next = { items: current.items.map((entry) => entry.id === item.id ? { ...entry, enabled, updatedAtMs: Date.now() } : entry), selectedConfigId: selected === item.id && !enabled ? null : selected }
      return { next, message: enabled ? `「${item.name}」已启用，可手动设为默认。` : `「${item.name}」已停用。${selected === item.id ? "已切回平台默认。" : ""}` }
    })
  }

  function remove(original: LocalLlmConfigItem) {
    return change((current) => {
      const item = requireUnchanged(current, original)
      const selected = activeId(current)
      return { next: { items: current.items.filter((entry) => entry.id !== item.id), selectedConfigId: selected === item.id ? null : selected }, message: `「${item.name}」已从此浏览器移除。${selected === item.id ? "已切回平台默认。" : ""}` }
    })
  }

  function clear(original: LocalLlmConfigStore) {
    return change((current) => {
      if (storeRevision(current) !== storeRevision(original)) throw new Error("连接列表已在其他页面变化，请关闭确认窗口后重新操作。")
      return { next: { items: [], selectedConfigId: null }, message: "此浏览器的全部自定义连接已移除，已切回平台默认。" }
    })
  }

  return { store, storageError, error, notice, ready: store !== null && !storageError, reload, clearFeedback, saveDraft, choose, toggle, remove, clear }
}
