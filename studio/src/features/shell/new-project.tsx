import { useState, type FormEvent, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"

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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { queries, useAction, useApi } from "@/lib/backend"
import { slugify } from "@/lib/utils"

interface Props {
  onCreated: (id: string) => void
  children?: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function NewProjectDialog({ onCreated, children, open, onOpenChange }: Props) {
  const [ownOpen, setOwnOpen] = useState(false)
  const setOpen = onOpenChange ?? setOwnOpen
  return (
    <Dialog open={open ?? ownOpen} onOpenChange={setOpen}>
      {children && <DialogTrigger asChild>{children}</DialogTrigger>}
      <DialogContent>
        <NewProjectForm
          onCreated={(id) => {
            setOpen(false)
            onCreated(id)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function NewProjectForm({ onCreated }: { onCreated: (id: string) => void }) {
  const api = useApi()
  const client = useQueryClient()
  const [title, setTitle] = useState("")
  const [customId, setCustomId] = useState<string | null>(null)
  const [brief, setBrief] = useState("")
  const id = customId ?? slugify(title)
  const badId = id !== "" && !/^[a-z0-9_-]+$/.test(id)

  const create = useAction("Couldn't create the project", {
    mutationFn: () => api.createProject({ id, title: title.trim(), brief }),
    onSuccess: async () => {
      await client.refetchQueries({ queryKey: queries.projects(api).queryKey })
      onCreated(id)
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (id && !badId) create.mutate()
  }

  return (
    <form onSubmit={submit} className="contents">
      <DialogHeader>
        <DialogTitle>New project</DialogTitle>
        <DialogDescription>You can change the brief at any time.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="np-title">Title</FieldLabel>
          <Input
            id="np-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Rooftop chase"
          />
        </Field>
        <Field data-invalid={badId || undefined}>
          <FieldLabel htmlFor="np-id">Folder name</FieldLabel>
          <Input
            id="np-id"
            required
            value={id}
            onChange={(e) => setCustomId(e.target.value)}
            aria-invalid={badId}
            aria-describedby="np-id-help"
            className="font-mono"
          />
          {badId ? (
            <FieldError id="np-id-help">Use only a-z, 0-9, _ and -</FieldError>
          ) : (
            <FieldDescription id="np-id-help">
              Saved in <code>projects/{id || "..."}</code>
            </FieldDescription>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="np-brief">Brief</FieldLabel>
          <Textarea
            id="np-brief"
            rows={6}
            className="max-h-64"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="What happens, in order. Who is in it. How the camera should feel."
          />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={!title.trim() || !id || badId || create.isPending}>
          {create.isPending && <Spinner />}
          Create project
        </Button>
      </DialogFooter>
    </form>
  )
}
