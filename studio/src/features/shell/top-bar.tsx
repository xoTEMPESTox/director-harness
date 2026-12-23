import { useState } from "react"
import { ChevronsUpDownIcon, MoonIcon, PlusIcon, SettingsIcon, SunIcon } from "lucide-react"

import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useOpenSettings } from "@/features/settings/settings-dialog"
import { AddressForm } from "@/features/shell/address-form"
import { NewProjectDialog } from "@/features/shell/new-project"
import type { ProjectSummary } from "@/lib/api"
import { useBackend, useHealth } from "@/lib/backend"
import { cn } from "@/lib/utils"

interface Props {
  projects?: ProjectSummary[]
  project?: ProjectSummary
  onOpen: (id: string) => void
}

export function TopBar({ projects, project, onOpen }: Props) {
  const openSettings = useOpenSettings()
  const health = useHealth()
  const [creating, setCreating] = useState(false)
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b bg-card px-3 sm:gap-2">
      <img src="./favicon.svg" alt="Studio" className="size-6" />
      {projects && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="min-w-0 shrink justify-start font-medium">
              <span className="truncate">{project?.title ?? "Projects"}</span>
              <ChevronsUpDownIcon className="text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuRadioGroup value={project?.id} onValueChange={onOpen}>
              {projects.map((p) => (
                <DropdownMenuRadioItem key={p.id} value={p.id}>
                  <span className="min-w-0 flex-1 truncate">{p.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {p.shots.length} {p.shots.length === 1 ? "shot" : "shots"}
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            {projects.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={() => setCreating(true)}>
              <PlusIcon /> New project
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <NewProjectDialog open={creating} onOpenChange={setCreating} onCreated={onOpen} />
      <div className="ms-auto flex items-center gap-1">
        <ConnectionStatus />
        {health.data && (
          <Button variant="ghost" size="icon" aria-label="Settings" onClick={openSettings}>
            <SettingsIcon />
          </Button>
        )}
        <ThemeToggle />
      </div>
    </header>
  )
}

function ConnectionStatus() {
  const { address } = useBackend()
  const health = useHealth()
  const [open, setOpen] = useState(false)
  const status = health.isSuccess ? "Connected" : health.isPending ? "Connecting" : "Not connected"
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" aria-label={`Backend: ${status}`}>
          <span
            className={cn(
              "size-2 rounded-full",
              health.isSuccess
                ? "bg-good"
                : health.isPending
                  ? "bg-muted-foreground"
                  : "bg-destructive"
            )}
          />
          <span className="max-sm:sr-only">{status}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-4">
        {health.isSuccess && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm [&_dd]:text-end [&_dt]:text-muted-foreground">
            <dt>Blender</dt>
            <dd>{health.data.blender ?? "not found"}</dd>
            <dt>ffmpeg</dt>
            <dd>{health.data.ffmpeg ? "ready" : "not found"}</dd>
            <dt>Agent</dt>
            <dd>{health.data.agent ? "ready" : "needs a key"}</dd>
            <dt>Backend version</dt>
            <dd>{health.data.version}</dd>
          </dl>
        )}
        <AddressForm key={address} onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  )
}

function ThemeToggle() {
  const { setTheme } = useTheme()
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Switch between light and dark"
      onClick={() =>
        setTheme(document.documentElement.classList.contains("dark") ? "light" : "dark")
      }
    >
      <SunIcon className="dark:hidden" />
      <MoonIcon className="hidden dark:block" />
    </Button>
  )
}
