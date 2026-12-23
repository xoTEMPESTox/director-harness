import { describe, expect, it } from "vitest"

import { readEvents, type ChatEvent } from "@/lib/sse"

function stream(chunks: (string | Uint8Array)[]) {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(typeof c === "string" ? encoder.encode(c) : c)
      controller.close()
    },
  })
}
async function read(chunks: (string | Uint8Array)[]) {
  const events: ChatEvent[] = []
  for await (const event of readEvents(stream(chunks))) events.push(event)
  return events
}
const text = (t: string) => `data: ${JSON.stringify({ type: "text", text: t })}\n\n`

describe("readEvents", () => {
  it("gives the same events however the bytes are cut, including inside a character", async () => {
    const bytes = new TextEncoder().encode(
      `${text("héllo 🎬")}data: {"type":"state"}\r\n\r\n: keep-alive\n\ndata: {"type":"done"}\n\n`
    )
    const expected = [{ type: "text", text: "héllo 🎬" }, { type: "state" }, { type: "done" }]
    for (let size = 1; size <= bytes.length; size++) {
      const chunks = []
      for (let i = 0; i < bytes.length; i += size) chunks.push(bytes.slice(i, i + size))
      expect(await read(chunks)).toEqual(expected)
    }
  })

  it("keeps the last event when the stream ends without a blank line", async () => {
    expect(await read([text("a"), 'data: {"type":"done"}'])).toEqual([
      { type: "text", text: "a" },
      { type: "done" },
    ])
  })

  it("reports a broken event and carries on", async () => {
    const events = await read(["data: {oops\n\n", text("still here")])
    expect(events.map((e) => e.type)).toEqual(["error", "text"])
  })

  it("closes the request when the reader stops early", async () => {
    let cancelled = false
    const body = new ReadableStream<Uint8Array>({
      pull: (c) => c.enqueue(new TextEncoder().encode(text("x"))),
      cancel: () => void (cancelled = true),
    })
    for await (const event of readEvents(body)) if (event) break
    expect(cancelled).toBe(true)
  })
})
