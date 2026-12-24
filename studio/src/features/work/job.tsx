import { useEffect, useEffectEvent, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronDownIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import type { Job } from "@/lib/api"
import { queries, useApi, useProjectCache, useProjectId } from "@/lib/backend"

/**
 * One background job slot, e.g. "render" or "generate/s01". The id survives a page reload, so progress
 * comes back. When the job finishes the project is refetched.
 */
export function useJob(slot: string, onDone: (job: Job) => void) {
  const api = useApi()
  const storageKey = `studio.job:${api.base}/${useProjectId()}/${slot}`
  const cache = useProjectCache()
  const [stored, setStored] = useState(() => ({
    key: storageKey,
    id: sessionStorage.getItem(storageKey),
  }))
  const id = stored.key === storageKey ? stored.id : sessionStorage.getItem(storageKey)
  const { data: job, error } = useQuery({ ...queries.job(api, id ?? ""), enabled: id !== null })

  const assign = (next: string | null) => {
    if (next === null) sessionStorage.removeItem(storageKey)
    else sessionStorage.setItem(storageKey, next)
    setStored({ key: storageKey, id: next })
  }
  const finish = useEffectEvent((finished: Job) => {
    sessionStorage.removeItem(storageKey)
    void cache.refresh()
    onDone(finished)
  })
  useEffect(() => {
    if (job?.status === "done") finish(job)
  }, [job])

  const failed = job?.status === "error" || error !== null
  return {
    start: assign,
    clear: () => assign(null),
    job,
    error: id === null ? null : error,
    isActive: id !== null && !failed && job?.status !== "done",
    isVisible: id !== null && job?.status !== "done",
  }
}
export type JobSlot = ReturnType<typeof useJob>

/** What generating and enhancing report in `progress.stage`. */
const STAGES: Record<string, string> = {
  package: "Building the package",
  queued: "Waiting in the provider's queue",
  sampling: "Generating the clip",
  upscaling: "Upscaling the clip",
  interpolating: "Adding the frames in between",
  saving: "Saving the clip",
}

export function JobProgress({ slot, label }: { slot: JobSlot; label: string }) {
  const { job, error, isVisible, isActive, clear } = slot
  if (!isVisible) return null
  const { done = 0, total = 0, stage } = job?.progress ?? {}
  const log = job?.log_tail.trimEnd()
  return (
    <section aria-label={label} className="flex flex-col gap-2.5 rounded-xl border bg-card p-3">
      <div className="flex items-center gap-2 text-sm">
        {isActive && <Spinner />}
        <span role="status" className="font-medium">
          {isActive
            ? job?.status === "running"
              ? ((stage && STAGES[stage]) ?? label)
              : "Waiting to start"
            : `${label} failed`}
        </span>
        <span className="ms-auto text-muted-foreground tabular-nums">
          {total > 1 &&
            (stage ? `Step ${Math.min(done + 1, total)} of ${total}` : `${done} of ${total}`)}
        </span>
        {!isActive && (
          <Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={clear}>
            <XIcon />
          </Button>
        )}
      </div>
      {isActive && total > 1 && <Progress aria-label={label} value={(done / total) * 100} />}
      {error && <p className="text-sm text-destructive">{error.message}</p>}
      {log && (
        <Collapsible key={String(isActive)} defaultOpen={!isActive}>
          <CollapsibleTrigger className="group flex items-center gap-1 rounded text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
            <ChevronDownIcon className="size-3.5 -rotate-90 transition-transform group-data-[state=open]:rotate-0" />
            Log
          </CollapsibleTrigger>
          <CollapsibleContent>
            <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-muted p-2.5 text-xs whitespace-pre-wrap">
              {log}
            </pre>
          </CollapsibleContent>
        </Collapsible>
      )}
    </section>
  )
}
