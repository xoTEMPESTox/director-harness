import { useCallback, useSyncExternalStore } from "react"
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query"
import { ClapperboardIcon, WifiOffIcon } from "lucide-react"

import { Alert, AlertAction, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { SettingsProvider } from "@/features/settings/settings-dialog"
import { ConnectDialog, ExampleNotice } from "@/features/shell/connect-dialog"
import { Disconnected } from "@/features/shell/disconnected"
import { NewProjectDialog } from "@/features/shell/new-project"
import { TopBar } from "@/features/shell/top-bar"
import { WorkspaceView } from "@/features/shell/workspace"
import { ApiError } from "@/lib/api"
import { BackendProvider, queries, useBackend, useHealth, WorkspaceProvider } from "@/lib/backend"

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      // Nothing to gain from retrying a request the backend understood and refused.
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status > 0),
    },
  },
})

export function App() {
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <BackendProvider>
          <SettingsProvider>
            <Shell />
            <ConnectDialog />
          </SettingsProvider>
        </BackendProvider>
        <Toaster
          position="bottom-left"
          mobileOffset={{ bottom: 72 }}
          toastOptions={{
            classNames: {
              description: "whitespace-pre-line wrap-anywhere max-h-36 overflow-y-auto",
            },
          }}
        />
      </TooltipProvider>
    </QueryClientProvider>
  )
}

/** The open project lives in the URL hash, so a reload or a shared link comes back to it. */
function useHashProject() {
  const id = useSyncExternalStore(
    (notify) => {
      addEventListener("hashchange", notify)
      return () => removeEventListener("hashchange", notify)
    },
    () => decodeURIComponent(location.hash.slice(1))
  )
  const open = useCallback((next: string) => {
    location.hash = encodeURIComponent(next)
  }, [])
  return [id, open] as const
}

function Shell() {
  const { api, showExample } = useBackend()
  const health = useHealth()
  const projects = useQuery({ ...queries.projects(api), enabled: health.isSuccess })
  const [wanted, open] = useHashProject()
  const project = projects.data?.find((p) => p.id === wanted) ?? projects.data?.[0]

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TopBar projects={projects.data} project={project} onOpen={open} />
      <ExampleNotice className="h-10 w-full justify-start rounded-none border-0 border-b pe-3 md:hidden" />
      {health.isError && health.data && (
        <Alert className="rounded-none border-x-0 border-t-0 py-2" role="status">
          <WifiOffIcon />
          <AlertTitle>Lost the backend. Trying again every few seconds.</AlertTitle>
          {showExample && (
            <AlertAction className="top-1">
              <Button size="sm" variant="outline" onClick={showExample}>
                Show the example
              </Button>
            </AlertAction>
          )}
        </Alert>
      )}
      {health.isError && !health.data ? (
        <Disconnected />
      ) : projects.isError && !projects.data ? (
        <LoadError message={projects.error.message} onRetry={() => void projects.refetch()} />
      ) : !projects.data ? (
        <LoadingColumns />
      ) : !project ? (
        <NoProjects onOpen={open} />
      ) : (
        <WorkspaceProvider key={`${api.base}/${project.id}`} projectId={project.id}>
          <WorkspaceView />
        </WorkspaceProvider>
      )}
    </div>
  )
}

function LoadingColumns() {
  return (
    <main className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[18rem_1fr_24rem]" aria-busy>
      <span className="sr-only" role="status">
        Loading
      </span>
      <Skeleton className="hidden rounded-xl lg:block" />
      <Skeleton className="rounded-xl" />
      <Skeleton className="hidden rounded-xl lg:block" />
    </main>
  )
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Empty className="flex-1" role="alert">
      <EmptyHeader>
        <EmptyTitle>That didn't load</EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  )
}

function NoProjects({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <Empty className="flex-1">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ClapperboardIcon />
        </EmptyMedia>
        <EmptyTitle>No projects yet</EmptyTitle>
        <EmptyDescription>
          Describe the scene you want. The agent turns the brief into a blockout you can refine.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <NewProjectDialog onCreated={onOpen}>
          <Button>New project</Button>
        </NewProjectDialog>
      </EmptyContent>
    </Empty>
  )
}
