import {
  createContext,
  useCallback,
  useContext,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CircleCheckIcon, CircleXIcon } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { isLocalPage, isOfficialPage, type Provider, type ProviderField } from "@/lib/api"
import {
  queries,
  useAction,
  useApi,
  useBackend,
  useHealth,
  useNeedsBackend,
  useSettings,
} from "@/lib/backend"

const ABOUT: Record<Provider["kind"], string> = {
  manual: "You get the prompt and files, run them in any video tool, and bring the clip back.",
  local: "Clips are made on this computer. Slower, nothing to pay.",
  api: "Clips are made in the cloud with your key. The provider charges you per clip.",
}
const COST: Record<Provider["kind"], string> = {
  manual: "No setup",
  local: "Free, your GPU",
  api: "Paid per clip",
}

const OpenSettingsContext = createContext<() => void>(() => {})
export const useOpenSettings = () => useContext(OpenSettingsContext)

/** One dialog for the whole app, so it outlives whichever button opened it. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const show = useCallback(() => setOpen(true), [])
  // One dialog at a time: the connect dialog takes its place, and it returns when that is closed.
  const { example } = useBackend()
  return (
    <OpenSettingsContext value={show}>
      {children}
      <Dialog open={open && !example?.isConnectOpen} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription>
              Keys are stored only on your machine, by the local backend. They are never shown again
              here.
            </DialogDescription>
          </DialogHeader>
          <SettingsBody />
        </DialogContent>
      </Dialog>
    </OpenSettingsContext>
  )
}

function useSaveSettings() {
  const api = useApi()
  const client = useQueryClient()
  return useAction("Couldn't save that", {
    mutationFn: api.saveSettings,
    onSuccess: (settings) => {
      client.setQueryData(queries.settings(api).queryKey, settings)
      void client.invalidateQueries({ queryKey: queries.health(api).queryKey })
    },
  })
}

function SettingsBody() {
  const settings = useSettings()
  const health = useHealth()
  const save = useSaveSettings()
  if (settings.isError && !settings.data)
    return (
      <div className="flex items-center justify-between gap-3 text-sm">
        <p>{settings.error.message}</p>
        <Button variant="outline" onClick={() => void settings.refetch()}>
          Try again
        </Button>
      </div>
    )
  if (!settings.data) return <Skeleton className="h-64 rounded-xl" />
  const { providers, agent } = settings.data
  // Show the choice at once; the saved value follows.
  const chosen = (save.isPending && save.variables.video_provider) || settings.data.video_provider

  return (
    <div className="flex flex-col gap-6">
      <FieldSet>
        <FieldLegend>Where clips come from</FieldLegend>
        <RadioGroup
          value={chosen}
          onValueChange={(video_provider) => save.mutate({ video_provider })}
        >
          {providers.map((provider) => (
            <div
              key={provider.id}
              className="rounded-xl border transition-colors has-data-[state=checked]:border-ring has-data-[state=checked]:bg-accent/50"
            >
              <FieldLabel
                htmlFor={`provider-${provider.id}`}
                className="w-full border-0! bg-transparent!"
              >
                <Field orientation="horizontal">
                  <RadioGroupItem value={provider.id} id={`provider-${provider.id}`} />
                  <FieldContent>
                    <FieldTitle>
                      {provider.label.replace(/\s*\(.*\)$/, "")}
                      <Badge variant="secondary">{COST[provider.kind]}</Badge>
                    </FieldTitle>
                    <FieldDescription>{ABOUT[provider.kind]}</FieldDescription>
                  </FieldContent>
                </Field>
              </FieldLabel>
              {provider.id === chosen && provider.kind !== "manual" && (
                <div className="flex flex-col gap-3 px-3 pb-3">
                  {provider.fields.map((field) => (
                    <SettingField key={fieldKey(field)} field={field} />
                  ))}
                  <TestProvider provider={provider} />
                </div>
              )}
            </div>
          ))}
        </RadioGroup>
      </FieldSet>
      <Separator />
      <FieldSet>
        <FieldLegend>Agent</FieldLegend>
        <FieldDescription>
          Lets the chat edit the blockout and render it. Anthropic charges you for what the agent
          uses.
        </FieldDescription>
        {agent.fields.map((field) => (
          <SettingField key={fieldKey(field)} field={field} />
        ))}
        {health.data?.agent_reason === "no_key" && (
          <FieldDescription>Add your key to turn the agent on.</FieldDescription>
        )}
        {health.data?.agent_reason === "sdk_missing" && (
          <FieldDescription>
            The backend is missing the agent's package. Run{" "}
            <code>pip install -r requirements.txt</code> and restart it, or use Docker, which
            includes it.
          </FieldDescription>
        )}
      </FieldSet>
      <p className="text-xs text-pretty text-muted-foreground">
        The backend accepts requests only from pages on localhost, the project's own site and the
        origins listed in <code>STUDIO_ORIGINS</code>.
        {!isLocalPage && !isOfficialPage && (
          <>
            {" "}
            For this page: <code className="wrap-anywhere">STUDIO_ORIGINS={location.origin}</code>
          </>
        )}
      </p>
    </div>
  )
}

/** Remounts a field, dropping what was typed, once its saved value changes. */
const fieldKey = ({ key, value, source }: ProviderField) => `${key}-${source}-${value}`

/** Secrets are write-only: once set, the only choices are replacing and clearing. */
function SettingField({ field }: { field: ProviderField }) {
  const save = useSaveSettings()
  const [text, setText] = useState(field.secret ? "" : (field.value ?? ""))
  const [replacing, setReplacing] = useState(false)
  const id = `setting-${field.key}`
  const write = (value: string) =>
    save.mutate(
      { values: { [field.key]: value } },
      { onSuccess: () => toast.success(value ? `${field.label} saved` : `${field.label} cleared`) }
    )
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (text.trim()) write(text.trim())
  }

  if (field.secret && field.set && !replacing)
    return (
      <div className="flex flex-col gap-1">
        <div className="flex min-h-8 items-center gap-2 text-sm">
          <span className="font-medium">{field.label}</span>
          <Badge className="bg-good-soft text-good">Set</Badge>
          <Button
            variant="outline"
            size="sm"
            className="ms-auto"
            onClick={() => setReplacing(true)}
          >
            Replace
          </Button>
          {field.source === "file" && (
            <Button variant="ghost" size="sm" disabled={save.isPending} onClick={() => write("")}>
              Clear
            </Button>
          )}
        </div>
        {field.source === "env" && (
          <FieldDescription>
            This comes from the backend's environment ({field.key}), so it can't be cleared here. A
            key you save here is used instead.
          </FieldDescription>
        )}
      </div>
    )
  return (
    <form onSubmit={submit}>
      <Field>
        <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
        <div className="flex gap-2">
          <Input
            id={id}
            type={field.secret ? "password" : "text"}
            autoComplete="off"
            autoFocus={replacing}
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {replacing && (
            <Button type="button" variant="ghost" onClick={() => setReplacing(false)}>
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            variant="outline"
            disabled={!text.trim() || text === field.value || save.isPending}
          >
            {save.isPending && <Spinner />}
            Save
          </Button>
        </div>
      </Field>
    </form>
  )
}

function TestProvider({ provider }: { provider: Provider }) {
  const api = useApi()
  const needsBackend = useNeedsBackend()
  const test = useMutation({ mutationFn: () => api.testProvider(provider.id) })
  const result = test.isError ? { ok: false, message: test.error.message } : test.data
  return (
    <div className="flex items-center gap-3">
      <Button
        variant="secondary"
        size="sm"
        onClick={() => needsBackend() || test.mutate()}
        disabled={test.isPending}
      >
        {test.isPending && <Spinner />}
        Test
      </Button>
      <p role="status" className="flex min-w-0 items-center gap-1.5 text-sm">
        {result && (
          <>
            {result.ok ? (
              <CircleCheckIcon className="size-4 shrink-0 text-good" />
            ) : (
              <CircleXIcon className="size-4 shrink-0 text-destructive" />
            )}
            <span className="min-w-0 wrap-anywhere">{result.message}</span>
          </>
        )}
      </p>
    </div>
  )
}
