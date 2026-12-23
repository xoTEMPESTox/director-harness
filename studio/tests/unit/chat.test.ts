import { describe, expect, it } from "vitest"

import type { Clip, ProjectState, Shot } from "@/lib/api"
import {
  addCard,
  applyEvent,
  cardFromTool,
  cardsFromChange,
  describeTool,
  messagesFromHistory,
  type ChatMessage,
} from "@/lib/chat"
import { currentPick } from "@/lib/shots"

const clip = (id: string, verdict: Clip["verdict"], created: string): Clip => ({
  id,
  verdict,
  created,
  model: "m",
  url: "/files/a.mp4",
  note: "",
})
const shot = (id: string, blockout: string | null, clips: Clip[] = []): Shot => ({
  id,
  title: id,
  seconds: 1,
  blockout,
  clips,
})
const state = (shots: Shot[], animatic: string | null = null): ProjectState => ({
  id: "p",
  title: "p",
  brief: "",
  locked: false,
  sheet: null,
  animatic,
  shots,
})
const empty: ChatMessage = { id: "m", role: "assistant", parts: [], created: "2026-01-01" }
const render = "python run.py animatic --project p --shots s01,s02"

describe("current pick", () => {
  it("is the newest good clip, whatever its position or time zone", () => {
    const s = shot("s", null, [
      clip("new-good", "good", "2026-01-02T12:00:00+05:30"), // 06:30 UTC
      clip("old-good", "good", "2026-01-02T06:00:00Z"),
      clip("newest-bad", "bad", "2026-01-03T00:00:00Z"),
    ])
    expect(currentPick(s)?.id).toBe("new-good")
  })
  it("is empty until something is marked good", () => {
    expect(currentPick(shot("s", null, [clip("a", "pending", "2026-01-01")]))).toBeUndefined()
  })
})

it("joins streamed text and finishes a tool when the next event arrives", () => {
  let m = applyEvent(empty, { type: "text", text: "a" })
  m = applyEvent(m, { type: "text", text: "b" })
  m = applyEvent(m, { type: "tool", name: "Read", summary: "x" })
  expect(m.parts).toMatchObject([{ text: "ab" }, { type: "tool", done: false }])
  m = applyEvent(m, { type: "text", text: "c" })
  expect(m.parts).toMatchObject([{ text: "ab" }, { done: true }, { text: "c" }])
})

describe("result cards", () => {
  it("come from new renders and new clips, not from untouched ones", () => {
    const before = state([shot("s01", "/a?v=1"), shot("s02", "/b?v=1")], "/x?v=1")
    const after = state(
      [shot("s01", "/a?v=2"), shot("s02", "/b?v=1", [clip("c1", "pending", "2026-01-01")])],
      "/x?v=2"
    )
    expect(cardsFromChange(before, after)).toEqual([
      { name: "render", data: { shots: ["s01"] } },
      { name: "clip", data: { shot: "s02", clip: "c1" } },
    ])
    expect(cardsFromChange(after, after)).toEqual([])
  })

  it("read the harness command, and ignore refused and unrelated ones", () => {
    const ids = ["s01", "s02", "s03"]
    const card = (summary: string) => cardFromTool({ name: "Bash", summary }, ids, true)
    expect(card(render)).toEqual({ name: "render", data: { shots: ["s01", "s02"] } })
    expect(card("python run.py handoff --project p --shots s03 --model wan")).toEqual({
      name: "handoff",
      data: { shots: ["s03"], model: "wan", live: true },
    })
    expect(card(`${render} (blocked: Work on --project q only.)`)).toBeNull()
    expect(card("projects/p/animatic.md")).toBeNull()
  })

  it("replace an older card about the same thing in one message", () => {
    const once = addCard(empty, { name: "render", data: { shots: ["s01"] } })
    const twice = addCard(once, { name: "render", data: { shots: ["s02"] } })
    expect(twice.parts).toEqual([
      { type: "card", card: { name: "render", data: { shots: ["s02"] } } },
    ])
  })

  it("appear once in history, on the latest message, since renders replace each other", () => {
    const record = { role: "assistant" as const, text: "ok", created: "2026-01-01" }
    const tools = [{ name: "Bash", summary: render }]
    const messages = messagesFromHistory(
      [
        { ...record, tools },
        { ...record, tools },
      ],
      ["s01"]
    )
    expect(messages.map((m) => m.parts.filter((p) => p.type === "card").length)).toEqual([0, 1])
  })
})

it("describes harness commands in plain words", () => {
  expect(describeTool("Bash", render)).toEqual({ action: "Render", detail: "s01, s02" })
  expect(describeTool("Read", "projects/p/BRIEF.md").detail).toBe("projects/p/BRIEF.md")
})
