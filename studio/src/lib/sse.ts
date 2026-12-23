/** Events the chat endpoint streams, one JSON object per SSE `data:` block. */
export type ChatEvent =
  | { type: "text"; text: string }
  | { type: "tool"; name: string; summary: string }
  | { type: "state" }
  | { type: "error"; message: string }
  | { type: "done" }

/** Reads a text/event-stream body. Chunks may split lines, events and multi-byte characters anywhere. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    for (;;) {
      const { done, value } = await reader.read()
      buffer += done ? decoder.decode() + "\n\n" : decoder.decode(value, { stream: true })
      // Keep a trailing \r back: its \n may be the first character of the next chunk.
      const held = !done && buffer.endsWith("\r")
      buffer = (held ? buffer.slice(0, -1) : buffer).replace(/\r\n?/g, "\n")
      const blocks = buffer.split("\n\n")
      buffer = (blocks.pop() ?? "") + (held ? "\r" : "")
      for (const block of blocks) {
        const event = parseBlock(block)
        if (event) yield event
      }
      if (done) return
    }
  } finally {
    // Also runs when the consumer stops early, so the request is not left open.
    await reader.cancel().catch(() => {})
  }
}

function parseBlock(block: string): ChatEvent | null {
  const data = block
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""))
    .join("\n")
  if (!data) return null // comments and keep-alives
  try {
    return JSON.parse(data) as ChatEvent
  } catch {
    return { type: "error", message: `Unreadable event from the backend: ${data.slice(0, 120)}` }
  }
}
