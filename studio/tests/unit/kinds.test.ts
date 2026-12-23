import { afterEach, expect, it } from "vitest"
import { FilmIcon } from "lucide-react"

import type { Assets } from "@/lib/api"
import { ASSET_KINDS, CLIP_KINDS, clipKindOf, itemsOf, kindsFor, type AssetKind } from "@/lib/kinds"
import { mentionCategories } from "@/lib/mentions"

const AUDIO = { "audio/*": [".mp3", ".wav"] }
const Viewer = () => null
const audio: AssetKind = {
  kind: "audio",
  group: "audio",
  shape: "files",
  title: "Audio",
  singular: "audio file",
  hint: "",
  accept: AUDIO,
  icon: FilmIcon,
  mention: "audio",
  Viewer,
}
const [assetCount, clipCount] = [ASSET_KINDS.length, CLIP_KINDS.length]
afterEach(() => {
  ASSET_KINDS.length = assetCount
  CLIP_KINDS.length = clipCount
})

it("takes a new kind from one entry in each list", () => {
  ASSET_KINDS.push(audio)
  CLIP_KINDS.push({ kind: "audio", accept: AUDIO, icon: FilmIcon, Viewer })
  const assets: Assets = { audio: [{ name: "clash.wav", url: "/files/clash.wav" }] }

  expect(itemsOf(assets, audio)[0].id).toBe("clash.wav")
  expect(mentionCategories(assets, []).map((c) => c.id)).toEqual(["audio"])
  expect(kindsFor(new File([], "a.mp3", { type: "audio/mpeg" }))).toEqual([audio])
  expect(clipKindOf("/files/voice.MP3?v=3").kind).toBe("audio")
  expect(clipKindOf("/files/shot.mp4?v=3").kind).toBe("video")
})

it("offers every kind that can take a dropped file", () => {
  const image = new File([], "a.png", { type: "image/png" })
  expect(kindsFor(image).map((k) => k.kind)).toEqual(["character", "environment"])
  expect(kindsFor(new File([], "a.pdf", { type: "application/pdf" }))).toEqual([])
})
