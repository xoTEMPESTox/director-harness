import { useQuery } from "@tanstack/react-query"
import { DownloadIcon, FileArchiveIcon, FileIcon, FilmIcon, ImageIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { Handoff } from "@/lib/api"
import { useApi, useBackend, useProjectId } from "@/lib/backend"

/**
 * Building writes files on the backend, so it only runs when asked (`refetch`). The example's are already built.
 * Shared by both columns.
 */
export function useHandoff(shots: string[], model: string) {
  const { api, example } = useBackend()
  const projectId = useProjectId()
  return useQuery({
    queryKey: [api.base, "project", projectId, "handoff", model, ...shots],
    queryFn: () => api.handoff(projectId, shots, model),
    enabled: example !== null,
    staleTime: Infinity,
    retry: false,
  })
}

const iconFor = (name: string) =>
  /\.(mp4|mov|webm)$/i.test(name)
    ? FilmIcon
    : /\.(png|jpe?g|webp)$/i.test(name)
      ? ImageIcon
      : FileIcon

/** The files that go with the prompt, in attach order. */
export function FileChips({ handoff }: { handoff: Handoff }) {
  const { media } = useApi()
  return (
    <ul
      className="flex flex-wrap gap-1.5 max-sm:flex-nowrap max-sm:overflow-x-auto"
      aria-label="Files to attach, in order"
    >
      {handoff.files.map((file) => {
        const Icon = iconFor(file.name)
        return (
          <li key={file.name} className="min-w-0 max-sm:shrink-0">
            <Button asChild variant="secondary" size="xs" className="max-w-full">
              <a href={media(file.url)} download={file.name} target="_blank" rel="noreferrer">
                <Icon />
                <span className="truncate">{file.name}</span>
                <DownloadIcon className="text-muted-foreground" />
                <span className="sr-only">Download</span>
              </a>
            </Button>
          </li>
        )
      })}
      {handoff.zip && (
        <li>
          <Button asChild variant="outline" size="xs">
            <a href={media(handoff.zip)} download target="_blank" rel="noreferrer">
              <FileArchiveIcon />
              Everything as zip
            </a>
          </Button>
        </li>
      )}
    </ul>
  )
}
