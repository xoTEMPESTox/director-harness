import { useState, type FormEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { PlugZapIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Command } from "@/features/shell/disconnected"
import { FALLBACK, isLocalPage, isOfficialPage, probeBackend } from "@/lib/api"
import { normaliseAddress, useBackend } from "@/lib/backend"
import { SITE_ROOT } from "@/lib/site"
import { cn } from "@/lib/utils"

/** Says that this is the example, and leads out of it. */
export function ExampleNotice({ className }: { className?: string }) {
  const { example } = useBackend()
  if (!example) return null
  return (
    <button
      type="button"
      onClick={() => example.setConnectOpen(true)}
      className={cn(
        "flex h-8 min-w-0 shrink-0 items-center gap-2 rounded-full border bg-card ps-3 pe-1 text-xs text-muted-foreground transition-colors outline-none hover:border-input hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring",
        className
      )}
    >
      <span className="size-2 shrink-0 rounded-full bg-blockout" aria-hidden />
      <span className="truncate">Example project, read-only</span>
      <span className="ms-auto rounded-full bg-blockout-soft px-2.5 py-1 font-medium text-blockout">
        Connect
      </span>
    </button>
  )
}

/** Pulls and starts the published image. A self-hosted copy of this page has to be named, or the backend refuses it. */
const RUN = [
  "docker run --rm --name director-harness -p 127.0.0.1:8000:8000",
  "-v director-projects:/app/projects -v director-out:/app/out -v director-settings:/app/.studio",
  ...(isLocalPage || isOfficialPage ? [] : [`-e STUDIO_ORIGINS=${location.origin}`]),
  "ghcr.io/xotempestox/director-harness",
].join(" ")

/** The one answer to everything the example can't do. Closes by itself when a backend shows up. */
export function ConnectDialog() {
  const { example } = useBackend()
  return (
    <Dialog open={example?.isConnectOpen ?? false} onOpenChange={example?.setConnectOpen}>
      <DialogContent className="max-h-[90dvh] gap-5 overflow-y-auto sm:max-w-lg sm:p-6">
        <DialogHeader>
          <span className="mb-1 flex size-10 items-center justify-center rounded-lg bg-blockout-soft text-blockout">
            <PlugZapIcon className="size-5" />
          </span>
          <DialogTitle className="text-lg">Connect your local backend</DialogTitle>
          <DialogDescription className="text-pretty">
            This is a saved example. Rendering, generating clips and the agent run on your own
            machine, so your files and keys stay there.
          </DialogDescription>
        </DialogHeader>
        <ConnectForm />
      </DialogContent>
    </Dialog>
  )
}

function ConnectForm() {
  const { address, example } = useBackend()
  const [text, setText] = useState(address)
  const connect = useMutation({
    mutationFn: async () => {
      const next = text.trim() ? normaliseAddress(text) : FALLBACK
      return { next, found: next && (await probeBackend(next)) }
    },
    onSuccess: ({ next, found }) => {
      if (next && found === "ok") example?.goLive(next)
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    connect.mutate()
  }
  const { next, found } = connect.data ?? {}
  const problem =
    !connect.data || found === "ok"
      ? null
      : !next
        ? "That isn't a web address."
        : found === "refused" && !isLocalPage
          ? isOfficialPage
            ? "Something is running there, but it doesn't answer this page. If it is an older copy of the project, update it with docker pull, or git pull in a clone, and start it again."
            : "Something is running there, but it doesn't answer this page yet. Stop it and start it with the command above, which names this page."
          : found === "other" || found === "refused"
            ? "That address answered, but it is not a Studio backend."
            : `Nothing answered at ${next}. Is it running${isLocalPage ? "" : ", and may this page reach your local network"}?`

  return (
    <form onSubmit={submit} className="contents">
      <div className="flex flex-col gap-2">
        <h3 className="font-medium">1. Start it with Docker</h3>
        <Command text={RUN} />
        <p className="text-muted-foreground">
          The first start downloads about 1 GB. You can also{" "}
          <a
            href={`${SITE_ROOT}studio.html#launch`}
            className="text-foreground underline underline-offset-3"
          >
            build it from the source
          </a>
          .
        </p>
      </div>
      <Field data-invalid={problem !== null || undefined}>
        <FieldLabel htmlFor="connect-address">2. Connect this page</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="connect-address"
            aria-label="Backend address"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              connect.reset()
            }}
            aria-invalid={problem !== null}
            aria-describedby="connect-help"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            className="h-9 font-mono"
          />
          <Button type="submit" size="lg" className="px-4" disabled={connect.isPending}>
            {connect.isPending && <Spinner />}
            Connect
          </Button>
        </div>
        {problem ? (
          <FieldError id="connect-help">{problem}</FieldError>
        ) : (
          <FieldDescription id="connect-help">
            {example?.isListening
              ? "The page is also looking for it and goes live by itself."
              : "Press Connect once it is running."}
          </FieldDescription>
        )}
      </Field>
      <DialogFooter className="block! text-xs text-pretty text-muted-foreground sm:-mx-6 sm:-mb-6 sm:px-6">
        Chrome may ask to let this page reach your local network: allow it. Safari can't call{" "}
        <code>http://localhost</code> from an https page, so open{" "}
        <a href={FALLBACK} className="underline underline-offset-3 hover:text-foreground">
          {FALLBACK}
        </a>{" "}
        there instead.
      </DialogFooter>
    </form>
  )
}
