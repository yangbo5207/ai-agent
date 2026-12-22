"use client"

import Link from "next/link"
import { useCallback, useEffect, useId, useState } from "react"
import { ArrowUpRight, Check, CircleAlert, Globe2, Laptop, PlugZap, Plus } from "lucide-react"

import {
  localLlmConfigChangedEventName,
  readLocalLlmConfigStore,
  selectLocalLlmConfig,
  type LocalLlmConfigStore,
} from "@/auth/local-llm-config"
import { Button } from "@/components/ui/button"
import styles from "../../_components/inbox/inbox-theme.module.css"

type StorageFailure = {
  kind: "read" | "write"
  message: string
  attemptedId?: string | null
}

function summarizeAddress(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" && url.protocol !== "http:") return "请在连接设置中检查地址"
    return `${url.origin}${url.pathname.replace(/\/$/, "")}`
  } catch {
    return "请在连接设置中检查地址"
  }
}

export function ProfileConnections() {
  const selectId = useId()
  const [store, setStore] = useState<LocalLlmConfigStore | null>(null)
  const [failure, setFailure] = useState<StorageFailure | null>(null)
  const [notice, setNotice] = useState("")

  const reload = useCallback(() => {
    setNotice("")
    try {
      setStore(readLocalLlmConfigStore())
      setFailure(null)
    } catch {
      setFailure({
        kind: "read",
        message: "暂时无法读取浏览器中的连接设置。请允许此站点使用本地存储后重试。",
      })
    }
  }, [])

  useEffect(() => {
    reload()
    window.addEventListener(localLlmConfigChangedEventName, reload)
    window.addEventListener("storage", reload)
    return () => {
      window.removeEventListener(localLlmConfigChangedEventName, reload)
      window.removeEventListener("storage", reload)
    }
  }, [reload])

  function chooseConnection(id: string | null) {
    setNotice("")
    try {
      const currentStore = readLocalLlmConfigStore()
      if (id && !currentStore.items.some((item) => item.id === id && item.enabled)) {
        setStore(currentStore)
        setFailure({
          kind: "read",
          message: "这条连接已被停用或移除。请重新读取设置，再选择其他连接。",
        })
        return
      }

      selectLocalLlmConfig(id)
      const updatedStore = readLocalLlmConfigStore()
      const selectedId = updatedStore.items.find(
        (item) => item.enabled && item.id === updatedStore.selectedConfigId,
      )?.id ?? null

      if (selectedId !== id) throw new Error("Connection selection was not saved")

      setStore(updatedStore)
      setFailure(null)
      setNotice("选择已保存，下一条聊天消息将使用此连接。")
    } catch {
      setFailure({
        kind: "write",
        attemptedId: id,
        message: "连接选择未能保存。请检查浏览器是否允许本地存储，然后重试。",
      })
    }
  }

  const enabledItems = store?.items.filter((item) => item.enabled) ?? []
  const selected = enabledItems.find((item) => item.id === store?.selectedConfigId) ?? null
  const canRead = store !== null && failure?.kind !== "read"

  return (
    <section
      aria-labelledby="profile-connections-title"
      className="scroll-mt-8 overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] sm:rounded-3xl"
      id="connections"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--companion-border)] px-5 py-5 sm:px-6">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]">
            <PlugZap aria-hidden="true" className="size-4" />
          </span>
          <div>
            <h2 className="text-sm font-medium text-[var(--companion-fg)]" id="profile-connections-title">聊天连接</h2>
            <p className="mt-1 text-xs text-[var(--companion-muted)]">为单聊和群聊选择默认模型。</p>
          </div>
        </div>
        <Button asChild className="h-9 rounded-full px-4 text-xs" variant="outline">
          <Link className={styles.textLink} href="/llm-access">
            管理连接 <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </Link>
        </Button>
      </div>

      <div className="space-y-5 px-5 py-5 sm:px-6">
        {failure ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] p-3 text-sm text-[var(--companion-danger)]" role="alert">
            <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
            <p className="min-w-0 flex-1 basis-48 leading-6">{failure.message}</p>
            <Button
              className="rounded-lg"
              onClick={() => failure.kind === "write" ? chooseConnection(failure.attemptedId ?? null) : reload()}
              size="sm"
              type="button"
              variant="outline"
            >
              重试
            </Button>
          </div>
        ) : null}

        {!canRead ? (
          <p aria-live="polite" className="py-4 text-sm text-[var(--companion-muted)]">
            {failure ? "连接状态暂时无法确认。" : "正在读取当前浏览器的设置…"}
          </p>
        ) : (
          <>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-medium text-[var(--companion-fg)]" htmlFor={selectId}>默认聊天连接</label>
                <span className="text-xs text-[var(--companion-dim)]">已保存 {store.items.length} 条 · 已启用 {enabledItems.length} 条</span>
              </div>
              <select
                className="h-11 w-full rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] px-3 text-sm text-[var(--companion-fg)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--companion-accent)]"
                id={selectId}
                onChange={(event) => chooseConnection(event.target.value || null)}
                value={selected?.id ?? ""}
              >
                <option value="">平台默认</option>
                {enabledItems.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.model}</option>)}
              </select>
              <p className="text-xs leading-5 text-[var(--companion-muted)]">下一条消息开始生效，不会改变已有的聊天记录。</p>
            </div>

            <div className="rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--companion-fg)]">
                {selected ? <PlugZap aria-hidden="true" className="size-4 text-[var(--companion-accent)]" /> : <Globe2 aria-hidden="true" className="size-4 text-[var(--companion-accent)]" />}
                <span className="min-w-0 flex-1 break-words">{selected?.name ?? "平台默认"}</span>
                <span className="shrink-0 rounded-md bg-[var(--companion-elevated)] px-2 py-1 text-[10px] font-normal text-[var(--companion-muted)]">当前选择</span>
              </div>
              {selected ? (
                <dl className="mt-4 grid grid-cols-[4rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-sm">
                  <dt className="text-[var(--companion-dim)]">服务商</dt>
                  <dd className="break-words text-[var(--companion-muted)]">{selected.providerName || "自定义服务"}</dd>
                  <dt className="text-[var(--companion-dim)]">模型</dt>
                  <dd className="break-all text-[var(--companion-muted)]">{selected.model}</dd>
                  <dt className="text-[var(--companion-dim)]">接口</dt>
                  <dd className="text-[var(--companion-muted)]">{selected.wireApi === "responses" ? "Responses" : "Chat Completions"}</dd>
                  <dt className="text-[var(--companion-dim)]">地址</dt>
                  <dd className="break-all text-[var(--companion-muted)]">{summarizeAddress(selected.baseURL)}</dd>
                </dl>
              ) : (
                <p className="mt-3 text-sm leading-6 text-[var(--companion-muted)]">使用平台提供的聊天模型，无需填写自己的密钥。</p>
              )}
            </div>

            {store.items.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--companion-border)] p-4">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-sm font-medium text-[var(--companion-fg)]">想使用自己的模型？</p>
                  <p className="mt-1 text-xs leading-5 text-[var(--companion-muted)]">添加连接后，就能在这里随时切换。</p>
                </div>
                <Button asChild className="h-9 rounded-full px-4 text-xs">
                  <Link className={styles.primaryLink} href="/llm-access"><Plus aria-hidden="true" className="size-4" />添加连接</Link>
                </Button>
              </div>
            ) : enabledItems.length === 0 ? (
              <p className="text-xs leading-5 text-[var(--companion-muted)]">你保存的连接都已停用。可前往「管理连接」启用，当前使用平台默认。</p>
            ) : (
              <p className="text-xs leading-5 text-[var(--companion-dim)]">已启用仅表示可以选择；如需确认服务是否可用，请在「管理连接」中测试。</p>
            )}
          </>
        )}

        {notice ? (
          <p className="flex items-start gap-2 text-sm leading-6 text-[var(--companion-accent)]" role="status">
            <Check aria-hidden="true" className="mt-1 size-4 shrink-0" />{notice}
          </p>
        ) : null}

        <div className="flex items-start gap-2.5 border-t border-[var(--companion-border)] pt-4 text-xs leading-6 text-[var(--companion-dim)]">
          <Laptop aria-hidden="true" className="mt-1 size-4 shrink-0" />
          <div>
            <p>自定义连接和密钥保存在当前浏览器，不随账号同步到其他设备；同一浏览器中的账号共用这份设置。</p>
            <p className="mt-1">使用自定义连接聊天时，密钥会随请求发送至本项目的 API 服务，再用于请求你配置的模型服务商。</p>
          </div>
        </div>
      </div>
    </section>
  )
}
