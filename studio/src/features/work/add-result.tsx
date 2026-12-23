import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { Dropzone } from "@/features/references/upload"
import type { Clip, Shot } from "@/lib/api"
import { useAction, useApi, useProjectCache, useProjectId } from "@/lib/backend"
import { CLIP_ACCEPT, HANDOFF_MODELS } from "@/lib/kinds"

interface Props {
  shot: Shot
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdded: (clip: Clip) => void
}

export function AddResultDialog({ shot, open, onOpenChange, onAdded }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <AddResultForm
          shot={shot}
          onAdded={(clip) => {
            onOpenChange(false)
            onAdded(clip)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function AddResultForm({ shot, onAdded }: Pick<Props, "shot" | "onAdded">) {
  const api = useApi()
  const projectId = useProjectId()
  const cache = useProjectCache()
  const [files, setFiles] = useState<File[]>([])
  const [model, setModel] = useState("")
  const [note, setNote] = useState("")
  const add = useAction("Couldn't add the clip", {
    mutationFn: () =>
      api.addClip(projectId, shot.id, { file: files[0], model: model.trim(), note: note.trim() }),
    onSuccess: async (clip) => {
      await cache.refresh()
      onAdded(clip)
    },
  })
  const ready = files.length > 0 && model.trim() !== ""
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (ready) add.mutate()
  }
  return (
    <form onSubmit={submit} className="contents">
      <DialogHeader>
        <DialogTitle>Add a result for {shot.id}</DialogTitle>
        <DialogDescription>A clip you made in a video model outside the Studio.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Dropzone accept={CLIP_ACCEPT} files={files} onFiles={setFiles} />
        <Field>
          <FieldLabel htmlFor="ar-model">Model</FieldLabel>
          <Input
            id="ar-model"
            required
            list="ar-models"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="Seedance 2.0"
          />
          <datalist id="ar-models">
            {HANDOFF_MODELS.map((m) => (
              <option key={m.id} value={m.label} />
            ))}
          </datalist>
        </Field>
        <Field>
          <FieldLabel htmlFor="ar-note">Note</FieldLabel>
          <Textarea
            id="ar-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Settings you used, first impression"
          />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={!ready || add.isPending}>
          {add.isPending && <Spinner />}
          {add.isPending ? "Uploading" : "Add clip"}
        </Button>
      </DialogFooter>
    </form>
  )
}
