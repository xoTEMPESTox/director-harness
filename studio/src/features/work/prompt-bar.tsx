import { useState } from "react"
import { PackageIcon, SparklesIcon } from "lucide-react"

import { CopyButton } from "@/components/copy-button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { useOpenSettings } from "@/features/settings/settings-dialog"
import { FileChips, useHandoff } from "@/features/work/handoff"
import type { JobSlot } from "@/features/work/job"
import type { Shot } from "@/lib/api"
import { useAction, useApi, useProjectId, useSettings } from "@/lib/backend"
import { HANDOFF_MODELS } from "@/lib/kinds"

const MODEL_KEY = "studio.handoff-model"

/** Prompt, files and settings for one shot's next clip. */
export function PromptBar({ shot, job }: { shot: Shot; job: JobSlot }) {
  const api = useApi()
  const projectId = useProjectId()
  const settings = useSettings()
  const openSettings = useOpenSettings()
  const [chosen, setModel] = useState(() => localStorage.getItem(MODEL_KEY) ?? HANDOFF_MODELS[0].id)
  const provider = settings.data?.providers.find((p) => p.id === settings.data.video_provider)
  const manual = !provider || provider.kind === "manual"
  // A provider that generates here only understands its own model's prompt.
  const fixed = provider?.model
  const model = fixed ?? chosen
  /** Edited prompts by model; without an edit the box shows the built one. */
  const [edits, setEdits] = useState<Record<string, string | undefined>>({})
  const handoff = useHandoff([shot.id], model)
  const prompt = edits[model] ?? handoff.data?.prompt ?? ""

  const generate = useAction("Couldn't start generating", {
    mutationFn: () =>
      api.generate(projectId, shot.id, {
        provider: provider?.id,
        prompt: prompt.trim() || undefined,
      }),
    onSuccess: ({ job: id }) => job.start(id),
  })
  const build = async () => {
    const { data } = await handoff.refetch()
    if (data) setEdits((all) => ({ ...all, [model]: undefined }))
  }

  const blocked = !shot.blockout
    ? "Render this shot first"
    : !provider?.configured
      ? "Finish the provider's settings first"
      : !prompt.trim()
        ? "Write a prompt first, or build the handoff"
        : undefined

  return (
    <section aria-label="Next clip" className="shrink-0 border-t bg-card p-3 sm:px-4">
      <InputGroup className="mx-auto h-auto max-w-5xl flex-col rounded-xl bg-background! opacity-100! has-[[data-slot=input-group-control]:focus-visible]:border-generated has-[[data-slot=input-group-control]:focus-visible]:ring-generated/25 dark:has-disabled:bg-background">
        <InputGroupTextarea
          aria-label={`Prompt for ${shot.id}`}
          value={prompt}
          onChange={(e) => setEdits({ ...edits, [model]: e.target.value })}
          placeholder={
            handoff.data
              ? "Nothing to build a prompt from yet. Describe the shot here, or add a character or arena and rebuild."
              : `Build the handoff to fill in the prompt for ${shot.id}`
          }
          className="max-h-28 min-h-16 w-full max-sm:max-h-20"
        />
        {handoff.data && (
          <InputGroupAddon align="block-end" className="cursor-default pb-0">
            <FileChips handoff={handoff.data} />
          </InputGroupAddon>
        )}
        {handoff.isError && (
          <InputGroupAddon align="block-end" className="pb-0">
            <p role="alert" className="text-destructive">
              {handoff.error.message}
            </p>
          </InputGroupAddon>
        )}
        <InputGroupAddon align="block-end" className="cursor-default flex-wrap">
          <Select
            value={model}
            disabled={Boolean(fixed)}
            onValueChange={(next) => {
              localStorage.setItem(MODEL_KEY, next)
              setModel(next)
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label="Write the prompt for"
              className="rounded-full bg-card"
            >
              <SelectValue>{HANDOFF_MODELS.find((m) => m.id === model)?.label}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {HANDOFF_MODELS.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  <span className="flex flex-col">
                    {m.label}
                    <span className="text-xs text-muted-foreground">{m.hint}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <InputGroupButton
            onClick={openSettings}
            size="sm"
            variant="outline"
            className="rounded-full bg-card"
          >
            {provider ? shortLabel(provider.label) : "Provider"}
          </InputGroupButton>

          <div className="ms-auto flex flex-wrap items-center gap-1.5">
            {prompt && <CopyButton text={prompt} label="Copy prompt" variant="ghost" size="sm" />}
            <InputGroupButton
              size="sm"
              variant={manual ? "default" : "outline"}
              className={
                manual ? "bg-generated text-white hover:bg-generated/85 dark:text-background" : ""
              }
              onClick={() => void build()}
              disabled={handoff.isFetching}
            >
              {handoff.isFetching ? <Spinner /> : <PackageIcon />}
              <span>
                {handoff.data ? "Rebuild" : "Build"}
                <span className="max-sm:sr-only"> handoff</span>
              </span>
            </InputGroupButton>
            {!manual && (
              <InputGroupButton
                size="sm"
                variant="default"
                className="bg-generated text-white hover:bg-generated/85 dark:text-background"
                onClick={() => generate.mutate()}
                disabled={blocked !== undefined || job.isActive || generate.isPending}
                title={blocked}
              >
                <SparklesIcon />
                Generate
              </InputGroupButton>
            )}
          </div>
        </InputGroupAddon>
      </InputGroup>
    </section>
  )
}

const shortLabel = (label: string) => label.replace(/\s*[(,].*$/, "")
