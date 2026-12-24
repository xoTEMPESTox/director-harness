import { useState } from "react"
import { LockIcon, LockOpenIcon } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { LoadError } from "@/App"
import { BlockoutStage } from "@/features/work/blockout"
import { ScenesStage } from "@/features/work/scenes"
import type { ProjectState } from "@/lib/api"
import {
  useAction,
  useApi,
  useNeedsBackend,
  useProjectCache,
  useProjectId,
  useProjectState,
  useWorkspace,
  type Stage,
} from "@/lib/backend"

export function WorkArea() {
  const state = useProjectState()
  const { stage, setStage } = useWorkspace()
  if (state.isError && !state.data)
    return <LoadError message={state.error.message} onRetry={() => void state.refetch()} />
  if (!state.data)
    return (
      <div className="flex flex-col gap-4 p-4" aria-busy>
        <Skeleton className="h-10 rounded-lg" />
        <Skeleton className="aspect-video rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
      </div>
    )

  const project = state.data
  // Unlocking (here or elsewhere) closes the second stage.
  const shown: Stage = project.locked ? stage : "blockout"
  return (
    <Tabs value={shown} onValueChange={(next) => setStage(next as Stage)} className="h-full gap-0">
      <nav
        aria-label="Stages"
        className="flex h-14 shrink-0 items-center gap-2 border-b px-3 sm:px-4"
      >
        <TabsList variant="line" className="contents">
          <StageTab
            value="blockout"
            step={1}
            label="Blockout"
            className="data-active:text-blockout dark:data-active:text-blockout"
          />
          <Separator className="w-auto! flex-1" />
          <LockButton project={project} />
          <Separator className="w-auto! flex-1" />
          <StageTab
            value="scenes"
            step={2}
            label="Scenes"
            disabled={!project.locked}
            className="data-active:text-generated dark:data-active:text-generated"
          />
        </TabsList>
      </nav>
      <TabsContent value="blockout" className="min-h-0">
        <ScrollArea className="h-full">
          <BlockoutStage project={project} />
        </ScrollArea>
      </TabsContent>
      <TabsContent value="scenes" className="min-h-0">
        <ScenesStage project={project} />
      </TabsContent>
    </Tabs>
  )
}

function StageTab({
  value,
  step,
  label,
  disabled,
  className,
}: {
  value: Stage
  step: number
  label: string
  disabled?: boolean
  className: string
}) {
  return (
    <TabsTrigger
      value={value}
      disabled={disabled}
      className={`h-9 flex-none gap-2 px-2 after:hidden ${className}`}
    >
      <span className="flex size-5 items-center justify-center rounded-full border border-current text-xs tabular-nums">
        {step}
      </span>
      {label}
    </TabsTrigger>
  )
}

function LockButton({ project }: { project: ProjectState }) {
  const api = useApi()
  const projectId = useProjectId()
  const cache = useProjectCache()
  const { setStage } = useWorkspace()
  const needsBackend = useNeedsBackend()
  const [asking, setAsking] = useState(false)
  const lock = useAction("Couldn't change the lock", {
    mutationFn: (locked: boolean) => api.setLocked(projectId, locked),
    onSuccess: (state) => {
      cache.set(state)
      setStage(state.locked ? "scenes" : "blockout")
      toast.success(state.locked ? "Blockout locked. On to the scenes." : "Blockout unlocked")
    },
  })
  const canLock = project.shots.some((s) => s.blockout)

  if (!project.locked)
    return (
      <Button
        onClick={() => lock.mutate(true)}
        disabled={!canLock || lock.isPending}
        title={canLock ? undefined : "Render a shot first"}
        className="bg-blockout text-white hover:bg-blockout/85 dark:text-background"
      >
        <LockOpenIcon />
        Lock blockout
      </Button>
    )
  return (
    <>
      <Button
        variant="outline"
        onClick={() => needsBackend() || setAsking(true)}
        disabled={lock.isPending}
      >
        <LockIcon />
        Locked
      </Button>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unlock the blockout?</AlertDialogTitle>
            <AlertDialogDescription>
              Your clips stay, but once the staging or camera changes they no longer match the shot
              they were made from.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it locked</AlertDialogCancel>
            <AlertDialogAction onClick={() => lock.mutate(false)}>Unlock</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
