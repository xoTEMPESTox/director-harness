import { useState } from "react"
import { BoxIcon, PlayIcon, RefreshCwIcon } from "lucide-react"
import { toast } from "sonner"

import { ImageViewer, SectionTitle, VideoThumb, VideoViewer } from "@/components/media"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { JobProgress, useJob } from "@/features/work/job"
import type { ProjectState, Shot } from "@/lib/api"
import {
  useAction,
  useApi,
  useBackend,
  useProjectCache,
  useProjectId,
  useWorkspace,
} from "@/lib/backend"
import { totalSeconds } from "@/lib/shots"
import { cn } from "@/lib/utils"

type View = "animatic" | "sheet" | "shot"

export function BlockoutStage({ project }: { project: ProjectState }) {
  const api = useApi()
  const projectId = useProjectId()
  const { media } = useApi()
  const { example } = useBackend()
  const cache = useProjectCache()
  const { setPanel } = useWorkspace()
  const { shots } = project
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [view, setView] = useState<View>("animatic")
  const playing = shots.find((s) => s.id === playingId && s.blockout)
  const selection = shots.filter((s) => picked.has(s.id)).map((s) => s.id)

  const renderJob = useJob("render", () => {
    setPicked(new Set())
    toast.success("Render finished")
  })
  const render = useAction("Couldn't start the render", {
    mutationFn: () => api.render(projectId, selection.length ? selection : undefined),
    onSuccess: ({ job }) => renderJob.start(job),
    // Refused when it was locked elsewhere, e.g. in another tab: show the real state.
    onSettled: (_, error) => error && cache.refresh(),
  })

  if (!shots.length)
    return (
      <Empty className="min-h-[70dvh]">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <BoxIcon />
          </EmptyMedia>
          <EmptyTitle>No shots yet</EmptyTitle>
          <EmptyDescription>
            Add your references and brief, then ask the agent to block out the first shots. They
            show up here as soon as they are rendered.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button className="min-[1100px]:hidden" onClick={() => setPanel("agent")}>
            Open the agent
          </Button>
        </EmptyContent>
      </Empty>
    )

  const toggle = (id: string, on: boolean) => {
    const next = new Set(picked)
    if (on) next.add(id)
    else next.delete(id)
    setPicked(next)
  }
  const play = (shot: Shot) => {
    setPlayingId(shot.id)
    setView("shot")
  }
  const shown: View = view === "shot" && !playing ? "animatic" : view

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 p-3 pb-10 sm:p-4">
      <Tabs value={shown} onValueChange={(next) => setView(next as View)}>
        <TabsList>
          <TabsTrigger value="animatic">Animatic</TabsTrigger>
          <TabsTrigger value="sheet">Contact sheet</TabsTrigger>
          {playing && <TabsTrigger value="shot">{playing.id}</TabsTrigger>}
        </TabsList>
        <TabsContent value="animatic">
          {project.animatic ? (
            <VideoViewer
              src={media(project.animatic)}
              label="Animatic"
              className="aspect-video w-full rounded-xl"
            />
          ) : (
            <NotRendered what="The animatic" />
          )}
        </TabsContent>
        <TabsContent value="sheet">
          {project.sheet ? (
            <ImageViewer
              src={media(project.sheet)}
              label="Contact sheet of the blockout"
              className="w-full rounded-xl bg-muted"
            />
          ) : (
            <NotRendered what="The contact sheet" />
          )}
        </TabsContent>
        {playing && (
          <TabsContent value="shot">
            <VideoViewer
              src={media(playing.blockout!)}
              label={`Blockout of ${playing.id}`}
              className="aspect-video w-full rounded-xl"
            />
          </TabsContent>
        )}
      </Tabs>

      <JobProgress slot={renderJob} label="Rendering" />

      <section aria-label="Shots" className="flex flex-col gap-3">
        <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
          <SectionTitle>Shots</SectionTitle>
          <span className="text-sm text-muted-foreground tabular-nums">
            {shots.length} in {totalSeconds(shots)} s
          </span>
          {/* The example is locked to show its clips; it still shows where rendering happens. */}
          {project.locked && !example ? (
            <p className="ms-auto text-sm text-muted-foreground">Unlock to render again.</p>
          ) : (
            <div className="ms-auto flex items-center gap-2">
              {selection.length > 0 && (
                <Button variant="ghost" onClick={() => setPicked(new Set())}>
                  Clear
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => render.mutate()}
                disabled={renderJob.isActive || render.isPending}
              >
                <RefreshCwIcon />
                {selection.length ? `Render ${selection.length} selected` : "Render all"}
              </Button>
            </div>
          )}
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {shots.map((shot) => (
            <li key={shot.id}>
              <ShotCard
                shot={shot}
                isPlaying={shown === "shot" && playing?.id === shot.id}
                isPicked={picked.has(shot.id)}
                onPlay={() => play(shot)}
                onPick={project.locked ? undefined : (on) => toggle(shot.id, on)}
              />
            </li>
          ))}
        </ul>
        {!project.locked && (
          <p className="text-sm text-pretty text-muted-foreground">
            Happy with the staging? Lock the blockout. That freezes staging and camera, so every
            clip you generate is compared against the same shot.
          </p>
        )}
      </section>
    </div>
  )
}

function NotRendered({ what }: { what: string }) {
  return (
    <div className="flex aspect-video flex-col items-center justify-center gap-1 rounded-xl border border-dashed p-4 text-center text-sm">
      <p className="font-medium">{what} isn't rendered yet</p>
      <p className="text-muted-foreground">
        Render the shots below, or ask the agent to block out your brief.
      </p>
    </div>
  )
}

function ShotCard({
  shot,
  isPlaying,
  isPicked,
  onPlay,
  onPick,
}: {
  shot: Shot
  isPlaying: boolean
  isPicked: boolean
  onPlay: () => void
  onPick?: (on: boolean) => void
}) {
  const { media } = useApi()
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border bg-card transition-colors",
        isPicked && "border-blockout",
        isPlaying && "ring-2 ring-blockout"
      )}
    >
      <button
        type="button"
        onClick={onPlay}
        disabled={!shot.blockout}
        className="group block w-full text-start outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className="sr-only">Play </span>
        <div className="relative aspect-video overflow-hidden bg-muted">
          {shot.blockout ? (
            <>
              <VideoThumb src={media(shot.blockout)} className="size-full" />
              <PlayIcon className="absolute inset-0 m-auto size-8 rounded-full bg-black/60 fill-white p-2 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
            </>
          ) : (
            <span className="flex size-full items-center justify-center text-xs text-muted-foreground">
              Not rendered
            </span>
          )}
        </div>
        <div className="flex items-baseline gap-2 px-2.5 py-2 text-sm">
          <span className="font-mono text-xs text-muted-foreground">{shot.id}</span>
          <span className="min-w-0 flex-1 truncate">{shot.title}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{shot.seconds} s</span>
        </div>
      </button>
      {onPick && (
        <Checkbox
          checked={isPicked}
          onCheckedChange={(on) => onPick(on === true)}
          aria-label={`Select ${shot.id} to render`}
          className="absolute start-2 top-2 size-5 border-white/70 bg-black/50 dark:bg-black/50 data-checked:border-blockout data-checked:bg-blockout dark:data-checked:bg-blockout"
        />
      )}
    </div>
  )
}
