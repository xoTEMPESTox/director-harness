import { useState } from "react"
import { FileTextIcon } from "lucide-react"
import Markdown from "react-markdown"

import { AddTile, SectionTitle } from "@/components/media"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import {
  useAction,
  useApi,
  useNeedsBackend,
  useProjectCache,
  useProjectId,
  useProjectState,
} from "@/lib/backend"

export function Brief() {
  const api = useApi()
  const projectId = useProjectId()
  const cache = useProjectCache()
  const needsBackend = useNeedsBackend()
  const { data: state } = useProjectState()
  /** null while reading; the text being edited otherwise. */
  const [draft, setDraft] = useState<string | null>(null)

  const save = useAction("Couldn't save the brief", {
    mutationFn: (brief: string) => api.saveBrief(projectId, brief),
    onSuccess: (saved) => {
      cache.set(saved)
      setDraft(null)
    },
  })

  return (
    <section aria-label="Brief" className="flex flex-col gap-2.5">
      <div className="flex h-7 items-center gap-2">
        <FileTextIcon className="size-4 text-muted-foreground" />
        <SectionTitle>Brief</SectionTitle>
        {state?.brief.trim() && draft === null && (
          <Button
            variant="ghost"
            size="sm"
            className="ms-auto"
            onClick={() => needsBackend() || setDraft(state.brief)}
          >
            Edit
          </Button>
        )}
      </div>
      {!state ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : draft === null ? (
        state.brief.trim() ? (
          <div className="prose-brief text-sm">
            <Markdown>{state.brief}</Markdown>
          </div>
        ) : (
          <AddTile
            title="Write the brief"
            hint="What happens, who is in it and how the camera should feel. The agent works from this."
            onClick={() => setDraft("")}
          />
        )
      ) : (
        <>
          <Textarea
            aria-label="Brief, in Markdown"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "s" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                save.mutate(draft)
              }
            }}
            className="max-h-[60dvh] min-h-64 bg-card font-mono text-xs leading-relaxed"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate(draft)} disabled={save.isPending}>
              {save.isPending && <Spinner />}
              Save brief
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
