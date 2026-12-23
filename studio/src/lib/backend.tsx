import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
} from "@tanstack/react-query"
import { toast } from "sonner"

import { ApiError, createApi, detectBackend, type Api, type ProjectState } from "@/lib/api"

const URL_KEY = "studio.backend"

interface Backend {
  api: Api
  /** What the address field shows: never empty, even when the backend is this page's own origin. */
  address: string
  setAddress: (address: string | null) => void
}
const BackendContext = createContext<Backend | null>(null)

/** "localhost:8000/" -> "http://localhost:8000". Null when it isn't an http(s) address. */
export function normaliseAddress(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `http://${text}`)
    return (url.origin + url.pathname).replace(/\/+$/, "")
  } catch {
    return null
  }
}

export function BackendProvider({ children }: { children: ReactNode }) {
  const [base, setBase] = useState<string | null>(() => localStorage.getItem(URL_KEY))
  useEffect(() => {
    if (base !== null) return
    let current = true
    void detectBackend().then((found) => current && setBase(found))
    return () => {
      current = false
    }
  }, [base])

  const value = useMemo<Backend | null>(() => {
    if (base === null) return null
    return {
      api: createApi(base),
      address: base || location.origin,
      setAddress(address) {
        if (address === null) localStorage.removeItem(URL_KEY)
        else localStorage.setItem(URL_KEY, address)
        setBase(address)
      },
    }
  }, [base])
  return value && <BackendContext value={value}>{children}</BackendContext>
}

export function useBackend() {
  const backend = useContext(BackendContext)
  if (!backend) throw new Error("useBackend needs a BackendProvider")
  return backend
}
export const useApi = () => useBackend().api

/** Query definitions, all keyed by backend address so switching backends never mixes data. */
export const queries = {
  health: (api: Api) =>
    queryOptions({
      queryKey: [api.base, "health"],
      queryFn: api.health,
      refetchInterval: (query) => (query.state.status === "error" ? 3000 : 15000),
      retry: false,
    }),
  projects: (api: Api) => queryOptions({ queryKey: [api.base, "projects"], queryFn: api.projects }),
  state: (api: Api, p: string) =>
    queryOptions({ queryKey: [api.base, "project", p, "state"], queryFn: () => api.state(p) }),
  assets: (api: Api, p: string) =>
    queryOptions({ queryKey: [api.base, "project", p, "assets"], queryFn: () => api.assets(p) }),
  chat: (api: Api, p: string) =>
    queryOptions({
      queryKey: [api.base, "project", p, "chat"],
      queryFn: () => api.chatHistory(p),
      staleTime: Infinity, // the open thread is the live copy
      gcTime: 0,
    }),
  settings: (api: Api) => queryOptions({ queryKey: [api.base, "settings"], queryFn: api.settings }),
  job: (api: Api, id: string) =>
    queryOptions({
      queryKey: [api.base, "job", id],
      queryFn: () => api.job(id),
      refetchInterval: (query) => {
        const status = query.state.data?.status
        if (status === "done" || status === "error") return false
        // A job the backend no longer knows (it restarted) will never finish.
        const error = query.state.error
        return error instanceof ApiError && error.status === 404 ? false : 1000
      },
      retry: false,
    }),
}

export type Stage = "blockout" | "scenes"
/** Which column a narrow screen shows. */
export type Panel = "references" | "work" | "agent"

interface Workspace {
  projectId: string
  stage: Stage
  setStage: (stage: Stage) => void
  shotId: string | null
  setShotId: (id: string) => void
  panel: Panel
  setPanel: (panel: Panel) => void
  /** Brings a stage into view from anywhere, e.g. from a card in the chat. */
  goTo: (stage: Stage, shotId?: string) => void
}
const WorkspaceContext = createContext<Workspace | null>(null)

export function WorkspaceProvider({
  projectId,
  children,
}: {
  projectId: string
  children: ReactNode
}) {
  const [stage, setStage] = useState<Stage>("blockout")
  const [shotId, setShotId] = useState<string | null>(null)
  const [panel, setPanel] = useState<Panel>("work")
  const value = useMemo(
    () => ({
      projectId,
      stage,
      setStage,
      shotId,
      setShotId,
      panel,
      setPanel,
      goTo(next: Stage, shot?: string) {
        setStage(next)
        if (shot) setShotId(shot)
        setPanel("work")
      },
    }),
    [projectId, stage, shotId, panel]
  )
  return <WorkspaceContext value={value}>{children}</WorkspaceContext>
}
export function useWorkspace() {
  const workspace = useContext(WorkspaceContext)
  if (!workspace) throw new Error("useWorkspace needs a WorkspaceProvider")
  return workspace
}
export const useProjectId = () => useWorkspace().projectId

export const useProjectState = () => useQuery(queries.state(useApi(), useProjectId()))
export const useAssets = () => useQuery(queries.assets(useApi(), useProjectId()))
export const useHealth = () => useQuery(queries.health(useApi()))
export const useSettings = () => useQuery(queries.settings(useApi()))

/** useMutation that reports failures as a toast. */
export function useAction<TData, TVars = void>(
  title: string,
  options: UseMutationOptions<TData, Error, TVars>
) {
  return useMutation<TData, Error, TVars>({
    ...options,
    onError: (error) => toast.error(title, { description: error.message }),
  })
}

export function useProjectCache() {
  const client = useQueryClient()
  const api = useApi()
  const p = useProjectId()
  return useMemo(() => {
    const { queryKey } = queries.state(api, p)
    return {
      get: () => client.getQueryData(queryKey),
      set: (state: ProjectState) => client.setQueryData(queryKey, state),
      refresh: () => client.invalidateQueries({ queryKey }),
      refetch: () => client.fetchQuery({ ...queries.state(api, p), staleTime: 0 }),
    }
  }, [client, api, p])
}
