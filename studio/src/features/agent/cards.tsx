/** Our result cards, rendered by assistant-ui wherever a message carries a matching data part. */
import { useEffect, type ReactNode } from "react"
import type { DataMessagePartProps } from "@assistant-ui/react"

import { CopyButton } from "@/components/copy-button"
import { ImageViewer, VideoViewer } from "@/components/media"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { VerdictButtons } from "@/features/work/clip-verdict"
import { FileChips, useHandoff } from "@/features/work/handoff"
import { useApi, useProjectState, useWorkspace } from "@/lib/backend"
import type { ResultCard } from "@/lib/chat"
import { clipKindOf, HANDOFF_MODELS } from "@/lib/kinds"

type CardProps<Name extends ResultCard["name"]> = DataMessagePartProps<
  Extract<ResultCard, { name: Name }>["data"]
>

function CardShell({
  title,
  meta,
  children,
}: {
  title: string
  meta?: ReactNode
  children: ReactNode
}) {
  return (
    <figure className="my-3 overflow-hidden rounded-xl border bg-background">
      {children}
      <figcaption className="flex min-h-10 flex-wrap items-center gap-2 px-3 py-1.5 text-sm">
        <span className="me-auto font-medium">{title}</span>
        {meta}
      </figcaption>
    </figure>
  )
}

export function RenderCard({ data }: CardProps<"render">) {
  const { data: state } = useProjectState()
  const { goTo } = useWorkspace()
  const { media } = useApi()
  if (!state) return <Skeleton className="my-3 aspect-video rounded-xl" />

  const shots = state.shots.filter((s) => data.shots.includes(s.id) && s.blockout)
  // One re-rendered shot is best seen on its own; otherwise show the cut.
  const views = [
    ...(shots.length === 1
      ? [{ id: "shot", label: shots[0].id, src: shots[0].blockout!, Viewer: VideoViewer }]
      : []),
    ...(state.animatic
      ? [{ id: "animatic", label: "Animatic", src: state.animatic, Viewer: VideoViewer }]
      : []),
    ...(state.sheet
      ? [{ id: "sheet", label: "Contact sheet", src: state.sheet, Viewer: ImageViewer }]
      : []),
  ]
  if (!views.length) return null
  return (
    <Tabs defaultValue={views[0].id} className="gap-0">
      <CardShell
        title={shots.length === 1 ? `${shots[0].id} ${shots[0].title}` : "New render"}
        meta={
          <Button variant="ghost" size="sm" onClick={() => goTo("blockout")}>
            All shots
          </Button>
        }
      >
        {views.map(({ id, label, src, Viewer }) => (
          <TabsContent key={id} value={id}>
            <Viewer src={media(src)} label={label} className="aspect-video w-full bg-muted" />
          </TabsContent>
        ))}
        {views.length > 1 && (
          <TabsList variant="line" className="mx-2 mt-1">
            {views.map(({ id, label }) => (
              <TabsTrigger key={id} value={id} className="px-2 text-xs">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        )}
      </CardShell>
    </Tabs>
  )
}

export function ClipCard({ data }: CardProps<"clip">) {
  const { data: state } = useProjectState()
  const { media } = useApi()
  const shot = state?.shots.find((s) => s.id === data.shot)
  const clip = shot?.clips.find((c) => c.id === data.clip)
  if (!shot || !clip) return null
  const { Viewer } = clipKindOf(clip.url)
  return (
    <CardShell
      title={`${shot.id}, ${clip.model}`}
      meta={<VerdictButtons shotId={shot.id} clip={clip} />}
    >
      <Viewer src={media(clip.url)} label={`Clip of ${shot.id}`} className="aspect-video w-full" />
    </CardShell>
  )
}

export function HandoffCard({ data }: CardProps<"handoff">) {
  const handoff = useHandoff(data.shots, data.model)
  const { data: package_, isFetching, isError, refetch } = handoff
  // Just built by the agent: show it. From history: rebuilding has a cost, so wait to be asked.
  useEffect(() => {
    if (data.live && !package_ && !isError) void refetch()
  }, [data.live, package_, isError, refetch])

  const model = HANDOFF_MODELS.find((m) => m.id === data.model)?.label ?? data.model
  return (
    <CardShell
      title={`${model} handoff`}
      meta={data.shots.map((id: string) => (
        <Badge key={id} variant="secondary">
          {id}
        </Badge>
      ))}
    >
      <div className="flex flex-col gap-3 border-b p-3">
        {package_ ? (
          <>
            <p className="max-h-40 overflow-y-auto text-xs leading-relaxed whitespace-pre-wrap">
              {package_.prompt}
            </p>
            <FileChips handoff={package_} />
            <CopyButton
              text={package_.prompt}
              label="Copy prompt"
              variant="outline"
              size="sm"
              className="self-start"
            />
          </>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            {isFetching && <Spinner />}
            {isError ? "Try again" : "Show prompt and files"}
          </Button>
        )}
        {isError && <p className="text-xs text-destructive">{handoff.error.message}</p>}
      </div>
    </CardShell>
  )
}
