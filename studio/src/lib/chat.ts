import type { ThreadMessageLike } from "@assistant-ui/react"

import type { ChatRecord, ProjectState } from "@/lib/api"
import { HANDOFF_MODELS } from "@/lib/kinds"
import type { ChatEvent } from "@/lib/sse"

/** A result shown inline in the feed. It names the thing; the card reads the live project state. */
export type ResultCard =
  | { name: "render"; data: { shots: string[] } }
  | { name: "clip"; data: { shot: string; clip: string } }
  | { name: "handoff"; data: { shots: string[]; model: string; live: boolean } }

type ToolPart = { type: "tool"; id: string; name: string; summary: string; done: boolean }
export type ChatPart =
  { type: "text"; text: string } | ToolPart | { type: "card"; card: ResultCard }

export interface ChatMessage {
  id: string
  role: "user" | "assistant"
  parts: ChatPart[]
  created: string
  /** Thumbnails of files added with this message; only known in the session that sent it. */
  images?: { name: string; url: string }[]
  error?: string
  stopped?: boolean
}

const finishTools = (parts: ChatPart[]) =>
  parts.map((p) => (p.type === "tool" && !p.done ? { ...p, done: true } : p))

/** The stream announces a tool when it starts; whatever arrives next means that tool has finished. */
export function applyEvent(message: ChatMessage, event: ChatEvent): ChatMessage {
  const parts = finishTools(message.parts)
  switch (event.type) {
    case "text": {
      const last = parts.at(-1)
      return last?.type === "text"
        ? {
            ...message,
            parts: [...parts.slice(0, -1), { type: "text", text: last.text + event.text }],
          }
        : { ...message, parts: [...parts, { type: "text", text: event.text }] }
    }
    case "tool":
      return {
        ...message,
        parts: [
          ...parts,
          {
            type: "tool",
            id: `${message.id}-${parts.length}`,
            name: event.name,
            summary: event.summary,
            done: false,
          },
        ],
      }
    case "error":
      return { ...message, parts, error: event.message }
    default:
      return { ...message, parts }
  }
}

/** Adds a card, replacing an earlier card about the same thing in this message. */
export function addCard(message: ChatMessage, card: ResultCard): ChatMessage {
  const same = (p: ChatPart) =>
    p.type === "card" &&
    p.card.name === card.name &&
    (card.name !== "clip" || (p.card.name === "clip" && p.card.data.clip === card.data.clip))
  return { ...message, parts: [...message.parts.filter((p) => !same(p)), { type: "card", card }] }
}

/** Result cards for what changed between two project states. */
export function cardsFromChange(
  before: ProjectState | undefined,
  after: ProjectState
): ResultCard[] {
  if (!before) return []
  const old = new Map(before.shots.map((s) => [s.id, s]))
  const rendered = after.shots
    .filter((s) => s.blockout && s.blockout !== old.get(s.id)?.blockout)
    .map((s) => s.id)
  const cards: ResultCard[] = []
  if (rendered.length || (after.animatic && after.animatic !== before.animatic))
    cards.push({ name: "render", data: { shots: rendered } })
  for (const shot of after.shots) {
    const known = new Set(old.get(shot.id)?.clips.map((c) => c.id))
    for (const clip of shot.clips)
      if (!known.has(clip.id)) cards.push({ name: "clip", data: { shot: shot.id, clip: clip.id } })
  }
  return cards
}

/**
 * The card for a harness command the agent ran (`python run.py animatic --project p --shots s01`). History
 * has nothing else to go by, and a handoff never shows up in the project state.
 */
export function cardFromTool(
  tool: { name: string; summary: string },
  shotIds: string[],
  live: boolean
): ResultCard | null {
  const step = /^python run\.py (\w+)(.*)$/.exec(tool.summary)
  if (!step || tool.summary.includes("(blocked:")) return null
  const words = new Set(step[2].match(/[\w-]+/g))
  const shots = shotIds.filter((id) => words.has(id))
  if (step[1] === "animatic" || step[1] === "sheet") return { name: "render", data: { shots } }
  if (step[1] === "handoff" && shots.length) {
    const model = HANDOFF_MODELS.find((m) => words.has(m.id)) ?? HANDOFF_MODELS[0]
    return { name: "handoff", data: { shots, model: model.id, live } }
  }
  return null
}

const STEP_LABELS: Record<string, string> = {
  animatic: "Render",
  sheet: "Contact sheet",
  depth: "Depth pass",
  handoff: "Handoff",
  compare: "Compare",
}
/** Plain words for a tool row: "Render f1" instead of the command line. */
export function describeTool(name: string, summary: string): { action: string; detail: string } {
  const step = /^python run\.py (\w+)/.exec(summary)?.[1]
  if (name === "Bash" && step) {
    const shots = /--shots[ =](\S+)/.exec(summary)?.[1].replaceAll(",", ", ")
    const blocked = /\(blocked: .*/.exec(summary)?.[0] ?? ""
    return {
      action: STEP_LABELS[step] ?? step,
      detail: [shots ?? "all shots", blocked].filter(Boolean).join(" "),
    }
  }
  return { action: name, detail: summary }
}

/** History has tools but no cards. Only the latest of each is still true, so only that one gets a card. */
export function messagesFromHistory(records: ChatRecord[], shotIds: string[]): ChatMessage[] {
  const seen = new Set<string>()
  return records
    .map((record, index): ChatMessage => ({
      id: `history-${index}`,
      role: record.role,
      created: record.created,
      error: record.error,
      parts: [
        ...(record.tools ?? []).map((t, n): ChatPart => ({
          type: "tool",
          id: `history-${index}-${n}`,
          ...t,
          done: true,
        })),
        ...(record.text ? [{ type: "text" as const, text: record.text }] : []),
      ],
    }))
    .reverse()
    .map((message) => {
      const cards = message.parts
        .filter((p) => p.type === "tool")
        .reverse()
        .map((tool) => cardFromTool(tool, shotIds, false))
        .filter((card): card is ResultCard => {
          if (!card || seen.has(card.name)) return false
          seen.add(card.name)
          return true
        })
      return cards.reduce(addCard, message)
    })
    .reverse()
}

export function toThreadMessage(message: ChatMessage): ThreadMessageLike {
  return {
    id: message.id,
    role: message.role,
    createdAt: new Date(message.created),
    content: message.parts.map((part) => {
      if (part.type === "text") return { type: "text" as const, text: part.text }
      if (part.type === "card")
        return { type: "data" as const, name: part.card.name, data: part.card.data }
      return {
        type: "tool-call" as const,
        toolCallId: part.id,
        toolName: part.name,
        args: { summary: part.summary },
        result: part.done ? "done" : undefined,
      }
    }),
    ...(message.role === "user" && {
      attachments: message.images?.map((image, n) => ({
        id: `${message.id}-image-${n}`,
        type: "image" as const,
        name: image.name,
        contentType: "image/*",
        status: { type: "complete" as const },
        content: [{ type: "image" as const, image: image.url }],
      })),
    }),
    ...(message.role === "assistant" &&
      (message.error
        ? {
            status: { type: "incomplete" as const, reason: "error" as const, error: message.error },
          }
        : message.stopped
          ? { status: { type: "incomplete" as const, reason: "cancelled" as const } }
          : {})),
  }
}
