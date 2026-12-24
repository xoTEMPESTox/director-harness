import { useState } from "react"
import {
  ChevronsUpDownIcon,
  MenuIcon,
  MoonIcon,
  PlusIcon,
  SettingsIcon,
  SunIcon,
} from "lucide-react"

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
import { ExampleNotice } from "@/features/shell/connect-dialog"
import { NewProjectDialog } from "@/features/shell/new-project"
import type { ProjectSummary } from "@/lib/api"
import { useBackend, useHealth, useNeedsBackend } from "@/lib/backend"
import { SITE, SITE_LINKS, SITE_ROOT } from "@/lib/site"
import { cn } from "@/lib/utils"

interface Props {
  projects?: ProjectSummary[]
  project?: ProjectSummary
  onOpen: (id: string) => void
}

/** In the docs site the bar looks like the site's own; see src/site.css. */
const ICON_BUTTON = SITE
  ? ({ variant: "outline", className: "site-icon-btn" } as const)
  : ({ variant: "ghost" } as const)

export function TopBar({ projects, project, onOpen }: Props) {
  const openSettings = useOpenSettings()
  const health = useHealth()
  const { example } = useBackend()
  const needsBackend = useNeedsBackend()
  const [creating, setCreating] = useState(false)
  return (
    <header
      className={cn(
        "flex shrink-0 items-center gap-1 border-b px-3 sm:gap-2",
        SITE ? "site-bar sm:px-4" : "h-12 bg-card"
      )}
    >
      {SITE ? <SiteBrand /> : <img src="./favicon.svg" alt="Studio" className="size-6" />}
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
            <DropdownMenuItem onSelect={() => needsBackend() || setCreating(true)}>
              <PlusIcon /> New project
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <NewProjectDialog open={creating} onOpenChange={setCreating} onCreated={onOpen} />
      <ExampleNotice className="max-md:hidden" />
      <div className={cn("ms-auto flex items-center gap-1", SITE && "gap-2")}>
        {SITE && <SiteLinks />}
        {!example && <ConnectionStatus />}
        {health.data && (
          <Button {...ICON_BUTTON} size="icon" aria-label="Settings" onClick={openSettings}>
            <SettingsIcon />
          </Button>
        )}
        <ThemeToggle />
        {SITE && <SiteMenu />}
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
      {...ICON_BUTTON}
      size="icon"
      aria-label="Switch between light and dark"
      onClick={() =>
        setTheme(document.documentElement.classList.contains("dark") ? "light" : "dark")
      }
    >
      <SunIcon className="hidden dark:block" />
      <MoonIcon className="dark:hidden" />
    </Button>
  )
}

function SiteBrand() {
  return (
    <>
      <a
        href={`${SITE_ROOT}index.html`}
        className="site-brand flex shrink-0 items-center gap-2.5 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        <img src="./favicon.svg" alt="" className="size-6" />
        <span className="max-sm:sr-only">director-harness</span>
      </a>
      <span aria-hidden className="text-lg font-light text-input max-sm:hidden">
        /
      </span>
    </>
  )
}

/** The docs site's nav, with the same type, spacing and marker. Narrow screens get it as a menu. */
function SiteLinks() {
  return (
    <nav aria-label="Main" className="me-1 flex items-center gap-0.5 max-[1239px]:hidden">
      {SITE_LINKS.map(({ label, href, current }) => (
        <a
          key={label}
          href={href}
          aria-current={current}
          className="site-link outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          {label}
        </a>
      ))}
    </nav>
  )
}

function SiteMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label="Menu"
          className="site-icon-btn min-[1240px]:hidden"
        >
          <MenuIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {SITE_LINKS.map(({ label, href, current }) => (
          <DropdownMenuItem key={label} asChild className="py-2">
            <a href={href} aria-current={current} className="aria-[current]:font-semibold">
              {label}
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
