import { useState } from "react"
import { CheckIcon, ClapperboardIcon, ScalingIcon, UploadIcon } from "lucide-react"
import { toast } from "sonner"

import { SectionTitle, VideoThumb, VideoViewer } from "@/components/media"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { AddResultDialog } from "@/features/work/add-result"
import { useUpdateClip, VerdictButtons } from "@/features/work/clip-verdict"
import { Compare } from "@/features/work/compare"
import { JobProgress, useJob, type JobSlot } from "@/features/work/job"
import { PromptBar } from "@/features/work/prompt-bar"
import type { Clip, ProjectState, Shot } from "@/lib/api"
import {
  useAction,
  useApi,
  useBackend,
  useNeedsBackend,
  useProjectId,
  useSettings,
  useWorkspace,
} from "@/lib/backend"
import { canEnhance, currentPick, sortedClips } from "@/lib/shots"
import { cn } from "@/lib/utils"

export function ScenesStage({ project }: { project: ProjectState }) {
  const { shotId, setShotId } = useWorkspace()
  const shot = project.shots.find((s) => s.id === shotId) ?? project.shots[0]
  return (
    <div className="flex h-full flex-col">
      <ShotStrip shots={project.shots} value={shot.id} onChange={setShotId} />
      <ShotWork key={shot.id} shot={shot} />
    </div>
  )
}

function ShotStrip({
  shots,
  value,
  onChange,
}: {
  shots: Shot[]
  value: string
  onChange: (id: string) => void
}) {
  const { media } = useApi()
  return (
    <div className="shrink-0 overflow-x-auto border-b">
      <ToggleGroup
        type="single"
        aria-label="Shot"
        value={value}
        onValueChange={(next) => next && onChange(next)}
        spacing={2}
        className="w-max px-3 py-2.5 sm:px-4"
      >
        {shots.map((shot) => {
          const picked = Boolean(currentPick(shot))
          const status = picked ? "has a pick" : `${shot.clips.length} clips`
          return (
            <ToggleGroupItem
              key={shot.id}
              value={shot.id}
              aria-label={`${shot.id} ${shot.title}, ${status}`}
              title={shot.title}
              className="h-auto flex-col items-stretch gap-1 rounded-lg p-1 hover:bg-accent data-[state=on]:bg-accent data-[state=on]:ring-2 data-[state=on]:ring-generated"
            >
              <span className="block h-11 w-20 overflow-hidden rounded-md bg-muted">
                {shot.blockout && <VideoThumb src={media(shot.blockout)} className="size-full" />}
              </span>
              <span className="flex items-center justify-between px-0.5 text-xs">
                <span className="font-mono">{shot.id}</span>
                {picked ? (
                  <CheckIcon className="size-3.5 text-good" />
                ) : (
                  shot.clips.length > 0 && (
                    <span className="text-muted-foreground tabular-nums">{shot.clips.length}</span>
                  )
                )}
              </span>
            </ToggleGroupItem>
          )
        })}
      </ToggleGroup>
    </div>
  )
}

function ShotWork({ shot }: { shot: Shot }) {
  const { media } = useApi()
  const { example } = useBackend()
  const needsBackend = useNeedsBackend()
  // The example lists the clip worth opening with first; a real project opens on its pick or newest clip.
  const [chosen, setChosen] = useState(example ? (shot.clips[0]?.id ?? null) : null)
  const [adding, setAdding] = useState(false)
  const generateJob = useJob(`generate/${shot.id}`, (job) => {
    if (job.outputs?.clip) setChosen(job.outputs.clip.id)
    toast.success(`New clip for ${shot.id}`)
  })
  const enhanceJob = useJob(`enhance/${shot.id}`, (job) => {
    if (job.outputs?.clip) setChosen(job.outputs.clip.id)
    toast.success(`Enhanced clip for ${shot.id}`)
  })
  const clips = sortedClips(shot)
  const pick = currentPick(shot)
  const shown = clips.find((c) => c.id === chosen) ?? pick ?? clips[0]

  return (
    <>
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto flex max-w-5xl flex-col gap-5 p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <SectionTitle>
              {shot.id} {shot.title}
            </SectionTitle>
            <span className="text-sm text-muted-foreground tabular-nums">{shot.seconds} s</span>
            <Button
              variant="outline"
              className="ms-auto"
              onClick={() => needsBackend() || setAdding(true)}
            >
              <UploadIcon />
              Add result
            </Button>
          </div>

          {shot.blockout && shown ? (
            <Compare
              key={shown.id}
              left={{ src: media(shot.blockout), label: "Blockout" }}
              right={{
                src: media(shown.url),
                label: shown.id === pick?.id ? `Current pick: ${shown.model}` : shown.model,
              }}
            />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {shot.blockout ? (
                <VideoViewer
                  src={media(shot.blockout)}
                  label={`Blockout of ${shot.id}`}
                  className="aspect-video w-full rounded-xl"
                />
              ) : (
                <div className="flex aspect-video items-center justify-center rounded-xl border text-sm text-muted-foreground">
                  No blockout for this shot
                </div>
              )}
              <div className="flex aspect-video flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center text-sm">
                <ClapperboardIcon className="size-5 text-generated" />
                <p className="font-medium">No clips yet</p>
                <p className="text-pretty text-muted-foreground">
                  Build the handoff below, run it in a video model and bring the result back.
                </p>
              </div>
            </div>
          )}

          <JobProgress slot={generateJob} label="Generating" />
          <JobProgress slot={enhanceJob} label="Enhancing" />

          {clips.length > 0 && (
            <section aria-label="Clips" className="flex flex-col gap-3">
              <SectionTitle>Clips</SectionTitle>
              <ul className="flex flex-col gap-2.5">
                {clips.map((clip) => (
                  <li key={clip.id}>
                    <ClipRow
                      shot={shot}
                      clip={clip}
                      isShown={clip.id === shown?.id}
                      isPick={clip.id === pick?.id}
                      onShow={() => setChosen(clip.id)}
                      enhanceJob={enhanceJob}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </ScrollArea>
      <PromptBar shot={shot} job={generateJob} />
      <AddResultDialog
        shot={shot}
        open={adding}
        onOpenChange={setAdding}
        onAdded={(clip) => setChosen(clip.id)}
      />
    </>
  )
}

const day = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
})

function ClipRow({
  shot,
  clip,
  isShown,
  isPick,
  onShow,
  enhanceJob,
}: {
  shot: Shot
  clip: Clip
  isShown: boolean
  isPick: boolean
  onShow: () => void
  enhanceJob: JobSlot
}) {
  const api = useApi()
  const projectId = useProjectId()
  const settings = useSettings()
  const enhance = useAction("Couldn't start enhancing", {
    mutationFn: () => api.enhance(projectId, shot.id, clip.id),
    onSuccess: ({ job: id }) => enhanceJob.start(id),
  })
  const source = shot.clips.find((c) => c.id === clip.enhanced?.source)
  const { media } = useApi()
  const { example } = useBackend()
  const update = useUpdateClip(shot.id, clip)
  const created = new Date(clip.created)
  const saveNote = (note: string) => {
    if (note.trim() !== clip.note) update.mutate({ note: note.trim() })
  }
  return (
    <article
      aria-label={clip.model}
      className={cn(
        "flex gap-3 rounded-xl border bg-card p-2 transition-colors",
        isShown && "border-generated"
      )}
    >
      <button
        type="button"
        onClick={onShow}
        aria-pressed={isShown}
        className="h-20 w-28 shrink-0 self-start overflow-hidden rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring sm:w-36"
      >
        <VideoThumb src={media(clip.url)} className="size-full" />
        <span className="sr-only">Compare {clip.model} with the blockout</span>
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <h3 className="truncate text-sm font-medium">{clip.model}</h3>
          {clip.enhanced && <Badge variant="secondary">Enhanced</Badge>}
          {isPick && <Badge className="bg-good-soft text-good">Current pick</Badge>}
          {!Number.isNaN(created.getTime()) && (
            <time dateTime={clip.created} className="text-xs text-muted-foreground max-sm:hidden">
              {day.format(created)}
            </time>
          )}
          <div className="sm:ms-auto">
            <VerdictButtons shotId={shot.id} clip={clip} />
          </div>
        </div>
        <Input
          key={clip.note}
          defaultValue={clip.note}
          readOnly={example !== null}
          placeholder="What worked, what didn't"
          aria-label={`Note on ${clip.model}`}
          onBlur={(e) => saveNote(e.currentTarget.value)}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="border-transparent bg-transparent px-1.5 hover:border-input dark:bg-transparent"
        />
        {clip.enhanced && (
          <p className="px-1.5 text-xs text-muted-foreground">
            {source
              ? `Made from ${source.model}, ${day.format(new Date(source.created))}. `
              : "Not the model's own output. "}
            {clip.enhanced.settings}.
          </p>
        )}
        {canEnhance(clip, settings.data) && (
          <Button
            variant="ghost"
            size="sm"
            className="self-start text-muted-foreground"
            disabled={enhanceJob.isActive || enhance.isPending}
            onClick={() => enhance.mutate()}
          >
            <ScalingIcon />
            Upscale to 1080p, 60 fps
          </Button>
        )}
      </div>
    </article>
  )
}
