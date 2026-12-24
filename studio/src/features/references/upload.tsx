import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"
import { useQueryClient } from "@tanstack/react-query"
import { UploadIcon, XIcon } from "lucide-react"
import { useDropzone } from "react-dropzone"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { queries, useAction, useApi, useAssets, useNeedsBackend, useProjectId } from "@/lib/backend"
import { ASSET_KINDS, itemsOf, type Accept, type AssetKind } from "@/lib/kinds"
import { mentionText } from "@/lib/mentions"
import { cn, slugify } from "@/lib/utils"

interface UploadRequest {
  /** Kinds to offer; one means the kind is already decided. */
  kinds: AssetKind[]
  files?: File[]
  /** Add to this existing character or environment. */
  target?: string
}
/** Opens the upload form. Resolves to the new reference's @-mention, or null when closed. */
type OpenUpload = (request: UploadRequest) => Promise<string | null>
const UploadContext = createContext<OpenUpload | null>(null)

export function useUpload() {
  const open = useContext(UploadContext)
  if (!open) throw new Error("useUpload needs an UploadProvider")
  return open
}

export function UploadProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<(UploadRequest & { key: number }) | null>(null)
  const [visible, setVisible] = useState(false)
  const settle = useRef<((mention: string | null) => void) | null>(null)
  const count = useRef(0)
  const needsBackend = useNeedsBackend()

  const open = useCallback<OpenUpload>(
    (next) => {
      if (needsBackend()) return Promise.resolve(null)
      settle.current?.(null)
      setRequest({ ...next, key: ++count.current })
      setVisible(true)
      return new Promise((resolve) => {
        settle.current = resolve
      })
    },
    [needsBackend]
  )
  const close = (mention: string | null) => {
    settle.current?.(mention)
    settle.current = null
    setVisible(false)
  }
  return (
    <UploadContext value={open}>
      {children}
      <Dialog open={visible} onOpenChange={(next) => !next && close(null)}>
        <DialogContent>
          {request && <UploadForm key={request.key} request={request} onDone={close} />}
        </DialogContent>
      </Dialog>
    </UploadContext>
  )
}

const NEW = "+new"

function UploadForm({
  request,
  onDone,
}: {
  request: UploadRequest
  onDone: (mention: string) => void
}) {
  const api = useApi()
  const projectId = useProjectId()
  const client = useQueryClient()
  const { data: assets } = useAssets()
  const [kindId, setKindId] = useState(request.kinds[0].kind)
  const [files, setFiles] = useState(request.files ?? [])
  const [target, setTarget] = useState(request.target ?? NEW)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")

  const kind = ASSET_KINDS.find((k) => k.kind === kindId) ?? request.kinds[0]
  const existing = itemsOf(assets, kind)
  const isEntity = kind.shape === "entities"
  const known = isEntity ? existing.find((item) => item.id === target) : undefined
  const id = known?.id ?? slugify(name)

  const add = useAction("Couldn't add the reference", {
    mutationFn: async () => {
      let result = assets
      for (const file of files)
        result = await api.addAsset(projectId, {
          kind: kind.kind,
          id: isEntity ? id : slugify(file.name.replace(/\.[^.]+$/, "")),
          name: known?.name ?? (isEntity ? name.trim() : file.name),
          description: known?.description ?? description,
          file,
        })
      return result!
    },
    onSuccess: (result) => {
      client.setQueryData(queries.assets(api, projectId).queryKey, result)
      // The backend cleans file names up, so look for the one that wasn't there before.
      const before = new Set(existing.map((item) => item.id))
      const added = itemsOf(result, kind).find((item) => !before.has(item.id))
      onDone(mentionText(kind.mention, isEntity ? id : (added?.id ?? files[0].name)))
    },
    onSettled: () =>
      client.invalidateQueries({ queryKey: queries.assets(api, projectId).queryKey }),
  })
  const ready = files.length > 0 && (!isEntity || id !== "")
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (ready) add.mutate()
  }

  return (
    <form onSubmit={submit} className="contents">
      <DialogHeader>
        <DialogTitle>
          {known
            ? `Add to ${known.name}`
            : request.kinds.length > 1
              ? "Add a reference"
              : `Add ${/^[aeiou]/.test(kind.singular) ? "an" : "a"} ${kind.singular}`}
        </DialogTitle>
        <DialogDescription>{kind.hint}</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Dropzone accept={kind.accept} files={files} onFiles={setFiles} multiple={isEntity} />
        {request.kinds.length > 1 && (
          <Field>
            <FieldLabel htmlFor="up-kind">What is it?</FieldLabel>
            <Select
              value={kindId}
              onValueChange={(next) => {
                setKindId(next)
                setTarget(NEW)
              }}
            >
              <SelectTrigger id="up-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {request.kinds.map((k) => (
                  <SelectItem key={k.kind} value={k.kind} className="first-letter:uppercase">
                    {k.singular}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        {isEntity && !request.target && existing.length > 0 && (
          <Field>
            <FieldLabel htmlFor="up-target">Add to</FieldLabel>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger id="up-target">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NEW}>A new {kind.singular}</SelectItem>
                {existing.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        {isEntity && !known && (
          <>
            <Field>
              <FieldLabel htmlFor="up-name">Name</FieldLabel>
              <Input
                id="up-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
              {id && (
                <FieldDescription>
                  Mention it as <code>{mentionText(kind.mention, id)}</code>
                </FieldDescription>
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="up-description">Description</FieldLabel>
              <Textarea
                id="up-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What it looks like. This goes into the video prompt."
              />
            </Field>
          </>
        )}
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={!ready || add.isPending}>
          {add.isPending && <Spinner />}
          {add.isPending ? "Uploading" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function Dropzone({
  accept,
  files,
  onFiles,
  multiple = false,
}: {
  accept: Accept
  files: File[]
  onFiles: (files: File[]) => void
  multiple?: boolean
}) {
  const { getRootProps, getInputProps, isDragActive, fileRejections } = useDropzone({
    accept,
    multiple,
    onDropAccepted: (dropped) => onFiles(multiple ? [...files, ...dropped] : dropped),
  })
  return (
    <div className="flex flex-col gap-2">
      <div
        {...getRootProps({
          role: "button",
          "aria-label": multiple ? "Choose files" : "Choose a file",
          className: cn(
            "flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-6 text-center text-sm transition-colors outline-none hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
            isDragActive && "border-ring bg-accent"
          ),
        })}
      >
        <input {...getInputProps()} />
        <UploadIcon className="size-5 text-muted-foreground" />
        <span>{isDragActive ? "Drop to add" : "Drop here, or click to choose"}</span>
        <span className="text-xs text-muted-foreground">
          {Object.values(accept).flat().join("  ")}
        </span>
      </div>
      {fileRejections.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {fileRejections[0].file.name} can't be used here.
        </p>
      )}
      {files.map((file, n) => (
        <div key={`${file.name}-${n}`} className="flex items-center gap-2 text-sm">
          <span className="min-w-0 flex-1 truncate">{file.name}</span>
          <span className="text-xs text-muted-foreground">
            {(file.size / 1024 / 1024).toFixed(1)} MB
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${file.name}`}
            onClick={() => onFiles(files.filter((_, i) => i !== n))}
          >
            <XIcon />
          </Button>
        </div>
      ))}
    </div>
  )
}
