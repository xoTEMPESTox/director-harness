import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { AtSignIcon, ImagePlusIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"

import { AddTile, SectionTitle } from "@/components/media"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { useInsertMention } from "@/features/agent/runtime"
import { Brief } from "@/features/references/brief"
import { useUpload } from "@/features/references/upload"
import type { MediaFile } from "@/lib/api"
import { queries, useAction, useApi, useAssets, useProjectId } from "@/lib/backend"
import { ASSET_KINDS, itemsOf, type AssetItem, type AssetKind } from "@/lib/kinds"
import { mentionText } from "@/lib/mentions"
import { cn } from "@/lib/utils"

export function ReferencesPanel() {
  return (
    <ScrollArea className="h-full [&>[data-slot=scroll-area-viewport]>div]:block!">
      <div className="flex flex-col gap-7 p-4 pb-8">
        {ASSET_KINDS.map((kind) => (
          <KindSection key={kind.kind} kind={kind} />
        ))}
        <Brief />
      </div>
    </ScrollArea>
  )
}

function KindSection({ kind }: { kind: AssetKind }) {
  const assets = useAssets()
  const upload = useUpload()
  const items = itemsOf(assets.data, kind)
  const add = () => void upload({ kinds: [kind] })
  const Icon = kind.icon
  return (
    <section aria-label={kind.title} className="flex flex-col gap-2.5">
      <div className="flex h-7 items-center gap-2">
        <Icon className="size-4 text-muted-foreground" />
        <SectionTitle>{kind.title}</SectionTitle>
        {items.length > 0 && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="ms-auto"
            onClick={add}
            aria-label={`Add ${kind.singular}`}
          >
            <PlusIcon />
          </Button>
        )}
      </div>
      {assets.isPending ? (
        <Skeleton className="h-28 rounded-xl" />
      ) : assets.isError ? (
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          Couldn't load these.
          <Button variant="outline" size="sm" onClick={() => void assets.refetch()}>
            Try again
          </Button>
        </div>
      ) : items.length === 0 ? (
        <AddTile title={`Add ${kind.singular}`} hint={kind.hint} onClick={add} />
      ) : (
        items.map((item) =>
          kind.shape === "entities" ? (
            <EntityCard key={item.id} kind={kind} item={item} />
          ) : (
            <FileCard key={item.id} kind={kind} item={item} />
          )
        )
      )}
    </section>
  )
}

function MentionButton({ kind, item }: { kind: AssetKind; item: AssetItem }) {
  const insert = useInsertMention()
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Mention ${item.name} in the chat`}
      title="Mention in the chat"
      onClick={() => {
        insert(mentionText(kind.mention, item.id))
        toast.success(`${item.name} added to your message`)
      }}
    >
      <AtSignIcon />
    </Button>
  )
}

function EntityCard({ kind, item }: { kind: AssetKind; item: AssetItem }) {
  const upload = useUpload()
  return (
    <article className="overflow-hidden rounded-xl border bg-card" aria-label={item.name}>
      <div
        className={cn(
          "flex gap-px overflow-x-auto bg-muted",
          item.files.length > 0 ? "h-32" : "h-10"
        )}
      >
        {item.files.map((file) => (
          <Thumbnail key={file.url} kind={kind} item={item} file={file} />
        ))}
        {item.files.length === 0 && (
          <p className="m-auto text-xs text-muted-foreground">No image, described in words only</p>
        )}
      </div>
      <div className="flex items-start gap-1 py-2 ps-3 pe-1.5">
        <div className="min-w-0 flex-1 py-0.5">
          <h3 className="truncate text-sm font-medium">{item.name}</h3>
          {item.description && (
            <p className="line-clamp-2 text-xs text-muted-foreground">{item.description}</p>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Add an image to ${item.name}`}
          title="Add an image"
          onClick={() => void upload({ kinds: [kind], target: item.id })}
        >
          <ImagePlusIcon />
        </Button>
        <RemoveEntity kind={kind} item={item} />
        <MentionButton kind={kind} item={item} />
      </div>
    </article>
  )
}

function RemoveEntity({ kind, item }: { kind: AssetKind; item: AssetItem }) {
  const api = useApi()
  const projectId = useProjectId()
  const client = useQueryClient()
  const remove = useAction(`Couldn't delete ${item.name}`, {
    mutationFn: () => api.deleteEntity(projectId, kind.kind, item.id),
    onSuccess: (assets) => client.setQueryData(queries.assets(api, projectId).queryKey, assets),
  })
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Delete ${item.name}`}
          title="Delete"
          disabled={remove.isPending}
        >
          <Trash2Icon />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {item.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This deletes the description and uploaded images, and new prompts leave this{" "}
            {kind.singular} out. You can't undo it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => remove.mutate()}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function Thumbnail({ kind, item, file }: { kind: AssetKind; item: AssetItem; file: MediaFile }) {
  const { media } = useApi()
  const { Viewer } = kind
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="min-w-24 flex-1 cursor-zoom-in bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <Viewer
            src={media(file.url)}
            label={`${item.name}, ${file.name}`}
            className="size-full object-cover object-top"
          />
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>{item.description || file.name}</DialogDescription>
        </DialogHeader>
        <Viewer
          src={media(file.url)}
          label={`${item.name}, ${file.name}`}
          className="max-h-[65dvh] w-full rounded-lg bg-muted"
        />
        <DialogFooter>
          <RemoveButton kind={kind} item={item} file={file} label="Remove image" />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function FileCard({ kind, item }: { kind: AssetKind; item: AssetItem }) {
  const { media } = useApi()
  const { Viewer } = kind
  const [file] = item.files
  return (
    <article className="overflow-hidden rounded-xl border bg-card" aria-label={item.name}>
      <Viewer src={media(file.url)} label={item.name} className="aspect-video w-full" />
      <div className="flex items-center gap-1 py-1.5 ps-3 pe-1.5">
        <h3 className="min-w-0 flex-1 truncate text-sm">{item.name}</h3>
        <RemoveButton kind={kind} item={item} file={file} />
        <MentionButton kind={kind} item={item} />
      </div>
    </article>
  )
}

/** Asks once more in place, instead of stacking a second dialog on the preview. */
function RemoveButton({
  kind,
  item,
  file,
  label,
}: {
  kind: AssetKind
  item: AssetItem
  file: MediaFile
  label?: string
}) {
  const api = useApi()
  const projectId = useProjectId()
  const client = useQueryClient()
  const [asking, setAsking] = useState(false)
  const remove = useAction("Couldn't remove it", {
    mutationFn: () => api.deleteAsset(projectId, kind.kind, item.id, file.name),
    onSuccess: (assets) => client.setQueryData(queries.assets(api, projectId).queryKey, assets),
  })
  if (asking)
    return (
      <Button
        variant="destructive"
        size="sm"
        autoFocus
        disabled={remove.isPending}
        onBlur={() => setAsking(false)}
        onClick={() => remove.mutate()}
      >
        Really remove?
      </Button>
    )
  return (
    <Button
      variant="ghost"
      size={label ? "sm" : "icon-sm"}
      aria-label={label ? undefined : `Remove ${item.name}`}
      title={label ? undefined : "Remove"}
      onClick={() => setAsking(true)}
    >
      <Trash2Icon />
      {label}
    </Button>
  )
}
