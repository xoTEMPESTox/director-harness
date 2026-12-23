import type { DirectiveFormatter } from "@assistant-ui/react"

import type { Assets, ShotRef } from "@/lib/api"
import { ASSET_KINDS, itemsOf } from "@/lib/kinds"

export interface MentionItem {
  id: string
  type: string
  label: string
  description?: string
  icon: string
}
export interface MentionCategory {
  id: string
  label: string
  items: MentionItem[]
}

export const SHOT_MENTION = "shot"

/** Everything `@` can point at in this project, grouped for the picker. */
export function mentionCategories(assets: Assets | undefined, shots: ShotRef[]): MentionCategory[] {
  return [
    ...ASSET_KINDS.map((kind) => ({
      id: kind.mention,
      label: kind.title,
      items: itemsOf(assets, kind).map((item) => ({
        id: item.id,
        type: kind.mention,
        label: item.name || item.id,
        icon: kind.mention,
      })),
    })),
    {
      id: SHOT_MENTION,
      label: "Shots",
      items: shots.map((s) => ({
        id: s.id,
        type: SHOT_MENTION,
        label: `${s.id} ${s.title}`,
        icon: SHOT_MENTION,
      })),
    },
  ].filter((category) => category.items.length > 0)
}

const PREFIXES = [...ASSET_KINDS.map((k) => k.mention), SHOT_MENTION]
// Ids may contain dots (file names) but never end in one, so "look at @shot:f3." keeps its full stop.
const MENTION = new RegExp(`@(${PREFIXES.join("|")}):([\\w%-]+(?:\\.[\\w%-]+)*)`, "g")

export const mentionText = (type: string, id: string) => `@${type}:${encodeURIComponent(id)}`

/**
 * Chips travel as plain text (`@char:hero`), which is what the agent reads. Parsing looks the label back
 * up, so a chip shows the reference's name rather than its id.
 */
export function createMentionFormatter(categories: MentionCategory[]): DirectiveFormatter {
  const labels = new Map(
    categories.flatMap((c) => c.items.map((i) => [`${i.type}:${i.id}`, i.label]))
  )
  return {
    serialize: (item) => mentionText(item.type, item.id),
    parse(text) {
      const segments: ReturnType<DirectiveFormatter["parse"]>[number][] = []
      let last = 0
      for (const match of text.matchAll(MENTION)) {
        const [raw, type, encoded] = match
        const id = safeDecode(encoded)
        if (match.index > last) segments.push({ kind: "text", text: text.slice(last, match.index) })
        segments.push({ kind: "mention", type, id, label: labels.get(`${type}:${id}`) ?? id })
        last = match.index + raw.length
      }
      if (last < text.length || !segments.length)
        segments.push({ kind: "text", text: text.slice(last) })
      return segments
    },
  }
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}
