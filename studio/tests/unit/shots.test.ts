import { expect, it } from "vitest"

import type { Clip, Settings } from "@/lib/api"
import { canEnhance } from "@/lib/shots"

const clip: Clip = {
  id: "a",
  model: "Wan",
  url: "a.mp4",
  verdict: "pending",
  note: "",
  created: "2026-12-24T12:00:00Z",
}
const settings = (configured: boolean) =>
  ({
    video_provider: "manual",
    providers: [{ id: "comfyui", configured }],
  }) as unknown as Settings

it("offers to enhance a model's own clip, only when ComfyUI is configured", () => {
  expect(canEnhance(clip, settings(true))).toBe(true)
  expect(canEnhance(clip, settings(false))).toBe(false)
  expect(canEnhance(clip, undefined)).toBe(false)
  const enhanced = { ...clip, enhanced: { source: "a", settings: "SeedVR2" } }
  expect(canEnhance(enhanced, settings(true))).toBe(false)
})
