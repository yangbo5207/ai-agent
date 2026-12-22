// Pace live replies before the SDK marks them complete and replaces their IDs
// with saved history. Network chunks can contain anything from one token to a
// whole reply; decode UTF-8 before splitting so Chinese and emoji stay intact.
export function createProgressiveTextStream(source: ReadableStream<BufferSource>, signal?: AbortSignal) {
  return source
    .pipeThrough(new TextDecoderStream(), { signal })
    .pipeThrough(new TransformStream<string, string>({
      async transform(text, controller) {
        const characters = Array.from(text)
        // Keep a large buffered reply from adding more than about two seconds.
        const step = Math.max(1, Math.ceil(characters.length / 120))
        for (let index = 0; index < characters.length; index += step) {
          signal?.throwIfAborted()
          if (typeof document !== "undefined" && document.hidden) {
            controller.enqueue(characters.slice(index).join(""))
            return
          }
          controller.enqueue(characters.slice(index, index + step).join(""))
          await new Promise<void>((resolve) => setTimeout(resolve, 16))
        }
      },
    }), { signal })
    .pipeThrough(new TextEncoderStream(), { signal })
}
