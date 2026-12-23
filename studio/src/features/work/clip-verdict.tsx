import { ThumbsDownIcon, ThumbsUpIcon } from "lucide-react"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { Clip, Verdict } from "@/lib/api"
import { useAction, useApi, useProjectCache, useProjectId } from "@/lib/backend"

export function useUpdateClip(shotId: string, clip: Clip) {
  const api = useApi()
  const projectId = useProjectId()
  const cache = useProjectCache()
  return useAction("Couldn't save that", {
    mutationFn: (patch: Partial<Pick<Clip, "verdict" | "note">>) =>
      api.updateClip(projectId, shotId, clip.id, {
        verdict: clip.verdict,
        note: clip.note,
        ...patch,
      }),
    onSuccess: (updated) => {
      const state = cache.get()
      if (!state) return
      cache.set({
        ...state,
        shots: state.shots.map((s) =>
          s.id === shotId
            ? { ...s, clips: s.clips.map((c) => (c.id === updated.id ? updated : c)) }
            : s
        ),
      })
    },
  })
}

/** Pressing the active verdict again takes it back to pending. */
export function VerdictButtons({ shotId, clip }: { shotId: string; clip: Clip }) {
  const update = useUpdateClip(shotId, clip)
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      aria-label={`Verdict for ${clip.model}`}
      value={clip.verdict === "pending" ? "" : clip.verdict}
      onValueChange={(next) => update.mutate({ verdict: (next || "pending") as Verdict })}
      disabled={update.isPending}
    >
      <ToggleGroupItem
        value="good"
        className="aria-checked:border-good aria-checked:bg-good-soft aria-checked:text-good data-[state=on]:bg-good-soft"
      >
        <ThumbsUpIcon />
        Good
      </ToggleGroupItem>
      <ToggleGroupItem
        value="bad"
        className="aria-checked:text-destructive data-[state=on]:bg-destructive/15"
      >
        <ThumbsDownIcon />
        Bad
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
