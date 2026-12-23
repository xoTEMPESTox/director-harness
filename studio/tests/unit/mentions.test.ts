import { expect, it } from "vitest"

import type { Assets } from "@/lib/api"
import { createMentionFormatter, mentionCategories } from "@/lib/mentions"

const assets: Assets = {
  characters: [{ id: "hero", name: "The Hero", description: "", images: [] }],
  environments: [],
  reference_videos: [{ name: "duel take 2.mp4", url: "/files/x" }],
}
const categories = mentionCategories(assets, [{ id: "f3", title: "dash parry", seconds: 5 }])
const formatter = createMentionFormatter(categories)

it("offers only groups that have something in them", () => {
  expect(categories.map((c) => c.id)).toEqual(["char", "ref", "shot"])
})

it("sends every kind of reference as plain text and reads it back with its name", () => {
  for (const item of categories.flatMap((c) => c.items)) {
    const text = formatter.serialize(item)
    expect(text).toMatch(/^@\w+:\S+$/)
    expect(formatter.parse(text)).toEqual([
      { kind: "mention", type: item.type, id: item.id, label: item.label },
    ])
  }
})

it("finds mentions inside a sentence without swallowing its punctuation", () => {
  const text = "Move @char:hero back in @shot:f3. Mail me@shot.com, not @nobody:x"
  const parts = formatter.parse(text)
  expect(parts.filter((p) => p.kind === "mention").map((p) => p.id)).toEqual(["hero", "f3"])
  expect(parts.at(-1)).toEqual({ kind: "text", text: ". Mail me@shot.com, not @nobody:x" })
})

it("still shows a mention of something that was removed", () => {
  expect(formatter.parse("@char:gone")).toEqual([
    { kind: "mention", type: "char", id: "gone", label: "gone" },
  ])
})
