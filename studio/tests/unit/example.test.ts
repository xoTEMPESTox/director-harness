import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

import { createExampleApi, NeedsBackendError } from "@/lib/example"

const api = createExampleApi()
/** Where the built app looks: its media URLs are relative to docs/studio/. */
const onDisk = (path: string) => resolve("../docs/studio", api.media(path))

/** Every string under a media key, wherever it sits in the data. */
function mediaIn(value: unknown, key = ""): string[] {
  if (typeof value === "string")
    return ["url", "blockout", "animatic", "sheet"].includes(key) ? [value] : []
  if (value === null || typeof value !== "object") return []
  return Object.entries(value).flatMap(([k, v]) => mediaIn(v, k))
}

describe("example project", () => {
  it("only points at files that ship with the docs site", async () => {
    const { shots } = await api.state("malenia")
    const handoffs = await Promise.all(shots.map((s) => api.handoff("malenia", [s.id], "wan")))
    const paths = mediaIn([await api.state("malenia"), await api.assets("malenia"), handoffs])
    expect(paths.length).toBeGreaterThan(50)
    expect(paths.filter((path) => !existsSync(onDisk(path)))).toEqual([])
  })

  it("has a prompt for every shot, and asks for a backend for the other models", async () => {
    const { shots } = await api.state("malenia")
    for (const { id } of shots)
      expect((await api.handoff("malenia", [id], "wan")).prompt).toMatch(/^Cinematic shot/)
    await expect(api.handoff("malenia", ["s01"], "seedance")).rejects.toThrow(NeedsBackendError)
  })

  it("refuses everything that would change something", async () => {
    await expect(api.render("malenia")).rejects.toThrow(NeedsBackendError)
    await expect(api.setLocked("malenia", false)).rejects.toThrow(NeedsBackendError)
    await expect(api.saveSettings({ video_provider: "fal" })).rejects.toThrow(NeedsBackendError)
    const reply = api.chat("malenia", "hi", new AbortController().signal)
    await expect(reply.next()).rejects.toThrow(NeedsBackendError)
  })
})
