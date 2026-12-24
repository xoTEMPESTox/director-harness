import type { Clip, Settings, Shot } from "@/lib/api"

const newestFirst = (a: Clip, b: Clip) => Date.parse(b.created) - Date.parse(a.created)

export const sortedClips = (shot: Shot) => [...shot.clips].sort(newestFirst)

/** The shot's current pick: its newest clip marked good. */
export const currentPick = (shot: Shot): Clip | undefined =>
  sortedClips(shot).find((c) => c.verdict === "good")

/** Enhancing runs in ComfyUI, whichever provider made the clip, and only on a clip as its model left it. */
export const canEnhance = (clip: Clip, settings: Settings | undefined): boolean =>
  !clip.enhanced && Boolean(settings?.providers.some((p) => p.id === "comfyui" && p.configured))

export const totalSeconds = (shots: { seconds: number }[]) =>
  Math.round(shots.reduce((sum, s) => sum + s.seconds, 0) * 100) / 100
