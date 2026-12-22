// Manual: node --experimental-strip-types apps/web/dev/inbox-text-stream.check.mjs
import assert from "node:assert/strict"
import { createProgressiveTextStream } from "../app/(dashboard)/_components/inbox/inbox-text-stream.ts"

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const timeout = AbortSignal.timeout(5_000)

// The first visible character must arrive before the upstream reply closes.
let upstream
const live = createProgressiveTextStream(new ReadableStream({
  start(controller) { upstream = controller },
}), timeout).getReader()
upstream.enqueue(encoder.encode("逐字输出"))
assert.equal(decoder.decode((await live.read()).value), "逐")
upstream.enqueue(encoder.encode("，而非等待整段。"))
upstream.close()
let rest = ""
for (;;) {
  const { value, done } = await live.read()
  if (done) break
  rest += decoder.decode(value)
}
assert.equal(rest, "字输出，而非等待整段。")

// UTF-8 sequences split across network reads must survive unchanged.
const unicode = "中文🙂👩‍💻é\n**Markdown**"
const splitBytes = createProgressiveTextStream(new ReadableStream({
  start(controller) {
    for (const byte of encoder.encode(unicode)) controller.enqueue(Uint8Array.of(byte))
    controller.close()
  },
}), timeout)
assert.equal(await new Response(splitBytes).text(), unicode)

// Stop discards the pending reveal and cancels the original source.
const abort = new AbortController()
const reason = new DOMException("Stopped", "AbortError")
let sourceCancelled
const cancelled = new Promise((resolve) => { sourceCancelled = resolve })
const pending = createProgressiveTextStream(new ReadableStream({
  start(controller) { controller.enqueue(encoder.encode("停止后不应继续输出")) },
  cancel(cause) { sourceCancelled(cause) },
}), AbortSignal.any([abort.signal, timeout])).getReader()
assert.equal(decoder.decode((await pending.read()).value), "停")
abort.abort(reason)
await assert.rejects(pending.read(), { name: "AbortError" })
assert.equal(await cancelled, reason)

// Provider failures propagate instead of looking like successful completion.
const failure = new Error("upstream failed")
const failed = createProgressiveTextStream(new ReadableStream({
  start(controller) { controller.error(failure) },
}), timeout)
await assert.rejects(new Response(failed).text(), failure)
console.log("Progressive chat stream checks passed.")
