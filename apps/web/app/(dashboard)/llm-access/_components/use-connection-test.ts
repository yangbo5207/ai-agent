"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { testLlmConnection } from "@/auth/api"
import type { LocalLlmConfigItem } from "@/auth/local-llm-config"
import { connectionRequestKey, connectionTestError, normalizeConnectionDraft, protocolLabel, validateConnection, type ConnectionTestResult } from "./connection-model"

export function useConnectionTest() {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ConnectionTestResult | null>(null)
  const controller = useRef<AbortController | null>(null)
  const generation = useRef(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; generation.current++; controller.current?.abort() }
  }, [])

  const cancel = useCallback(() => {
    generation.current++
    controller.current?.abort()
    controller.current = null
    if (mounted.current) setBusy(false)
  }, [])
  const clear = useCallback(() => { if (mounted.current) setResult(null) }, [])

  async function test(item: LocalLlmConfigItem) {
    if (controller.current) return null
    const config = normalizeConnectionDraft(item)
    const requestKey = connectionRequestKey(config)
    const errors = validateConnection(config)
    const invalid = errors.baseURL || errors.apiKey || errors.model
    if (invalid) {
      const failure: ConnectionTestResult = { requestKey, status: "error", message: invalid, checkedAtMs: Date.now() }
      setResult(failure)
      return failure
    }
    const current = ++generation.current
    const abortController = new AbortController()
    controller.current = abortController
    setBusy(true); setResult(null)
    let timedOut = false
    const timer = window.setTimeout(() => { timedOut = true; abortController.abort() }, 35_000)
    try {
      const response = await testLlmConnection({ config: {
        baseURL: config.baseURL, apiKey: config.apiKey, model: config.model,
        wireApi: config.wireApi === "responses" ? "responses" : "chat_completions",
        ...(config.reasoningEffort ? { reasoningEffort: config.reasoningEffort } : {}),
      } }, abortController.signal)
      if (mounted.current && current === generation.current) {
        const success: ConnectionTestResult = { requestKey, status: "success", message: `${protocolLabel(response.protocol)} 测试请求成功，HTTP ${response.upstreamStatus}。`, latencyMs: response.latencyMs, checkedAtMs: Date.now() }
        setResult(success)
        return success
      }
    } catch (error) {
      if (mounted.current && current === generation.current && (!abortController.signal.aborted || timedOut)) {
        const failure: ConnectionTestResult = { requestKey, status: "error", message: timedOut ? "等待测试响应超时，请检查服务地址和网络后重试。" : connectionTestError(error, config), checkedAtMs: Date.now() }
        setResult(failure)
        return failure
      }
    } finally {
      window.clearTimeout(timer)
      if (current === generation.current) { controller.current = null; if (mounted.current) setBusy(false) }
    }
    return null
  }

  return { busy, result, test, cancel, clear }
}
