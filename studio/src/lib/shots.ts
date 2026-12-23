import type { Clip, Shot } from "@/lib/api"

const newestFirst = (a: Clip, b: Clip) => Date.parse(b.created) - Date.parse(a.created)

export const sortedClips = (shot: Shot) => [...shot.clips].sort(newestFirst)

/** The shot's current pick: its newest clip marked good. */
export const currentPick = (shot: Shot): Clip | undefined =>
  sortedClips(shot).find((c) => c.verdict === "good")

export const totalSeconds = (shots: { seconds: number }[]) =>
  Math.round(shots.reduce((sum, s) => sum + s.seconds, 0) * 100) / 100
