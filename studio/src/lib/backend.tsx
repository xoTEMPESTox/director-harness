import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
} from "@tanstack/react-query"
import { toast } from "sonner"

import {
  ApiError,
  createApi,
  detectBackend,
  FALLBACK,
  mayProbe,
  type Api,
  type ProjectState,
} from "@/lib/api"
import { createExampleApi, NeedsBackendError } from "@/lib/example"
import { SITE } from "@/lib/site"

const URL_KEY = "studio.backend"

interface Backend {
  api: Api
  /** What the address field shows: never empty, even when the backend is this page's own origin. */
  address: string
  setAddress: (address: string | null) => void
  /** Set while the read-only example stands in for a backend (docs site only). */
  example: Example | null
  /** Docs site only: leaves a backend that stopped answering. */
  showExample?: () => void
}
interface Example {
  /** False when the browser wants a click before this page may look for a backend by itself. */
  isListening: boolean
  isConnectOpen: boolean
  setConnectOpen: (open: boolean) => void
  /** Goes live with a backend that has just answered. */
  goLive: (address: string) => void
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
  return SITE ? <SiteBackend>{children}</SiteBackend> : <DirectBackend>{children}</DirectBackend>
}

/** On the docs site: the example project until a backend answers, then that backend. */
function SiteBackend({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const [address, setAddress] = useState(() => localStorage.getItem(URL_KEY) ?? FALLBACK)
  const [isConnectOpen, setConnectOpen] = useState(false)
  const { data: found, isPending } = useQuery({
    queryKey: ["found", address],
    queryFn: async () => (await mayProbe(address)) && (await createApi(address).health()).ok,
    staleTime: Infinity,
    retry: false,
    refetchInterval: (query) => (query.state.data ? false : 4000),
  })
  // A backend that is already running answers at once; don't flash the example before it.
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 400)
    return () => clearTimeout(timer)
  }, [])
  const mode = found ? "live" : isPending && !waited ? "looking" : "example"

  const sawExample = useRef(false)
  useEffect(() => {
    if (mode === "example") sawExample.current = true
    if (mode === "live" && sawExample.current) {
      sawExample.current = false
      toast.success("Your backend is connected", {
        description: `The Studio is live on ${address}. These are your own projects now.`,
      })
    }
  }, [mode, address])

  const value = useMemo<Backend>(() => {
    const remember = (next: string | null) => {
      if (next === null) localStorage.removeItem(URL_KEY)
      else localStorage.setItem(URL_KEY, next)
      setAddress(next ?? FALLBACK)
    }
    if (mode === "live")
      return {
        api: createApi(address),
        address,
        setAddress: remember,
        example: null,
        showExample() {
          setConnectOpen(false)
          void client.resetQueries({ queryKey: ["found", address] })
        },
      }
    return {
      api: createExampleApi(),
      address,
      setAddress: remember,
      example: {
        isListening: found !== false,
        isConnectOpen,
        setConnectOpen,
        goLive(next) {
          setConnectOpen(false)
          client.setQueryData(["found", next], true)
          remember(next)
        },
      },
    }
  }, [mode, address, found, isConnectOpen, client])
  return mode !== "looking" && <BackendContext value={value}>{children}</BackendContext>
}

function DirectBackend({ children }: { children: ReactNode }) {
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
      example: null,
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

/**
 * For buttons that open a form or a question first: in the example it opens the connect dialog instead and
 * returns true. Buttons that act at once need nothing, `useAction` catches those.
 */
export function useNeedsBackend() {
  const { example } = useBackend()
  return useCallback(() => {
    example?.setConnectOpen(true)
    return example !== null
  }, [example])
}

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
  // The example opens on a finished shot next to its blockout.
  const { example } = useBackend()
  const [stage, setStage] = useState<Stage>(example ? "scenes" : "blockout")
  const [shotId, setShotId] = useState<string | null>(example ? "s03" : null)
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

/** useMutation that reports failures as a toast, or in the example as the connect dialog. */
export function useAction<TData, TVars = void>(
  title: string,
  options: UseMutationOptions<TData, Error, TVars>
) {
  const { example } = useBackend()
  return useMutation<TData, Error, TVars>({
    ...options,
    onError: (error) => {
      if (error instanceof NeedsBackendError) example?.setConnectOpen(true)
      else toast.error(title, { description: error.message })
    },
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
