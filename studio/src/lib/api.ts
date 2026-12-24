/** The only module that talks to the backend. A contract change should be an edit to this file. */
import { readEvents, type ChatEvent } from "@/lib/sse"

export interface Health {
  ok: boolean
  blender: string | null
  ffmpeg: boolean
  version: string
  agent: boolean
  /** Why the agent is off; null when it is on. */
  agent_reason: "no_key" | "sdk_missing" | null
}
export interface ShotRef {
  id: string
  title: string
  seconds: number
}
export interface ProjectSummary {
  id: string
  title: string
  shots: ShotRef[]
}
export type Verdict = "pending" | "good" | "bad"
export interface Clip {
  id: string
  model: string
  url: string
  verdict: Verdict
  note: string
  created: string
  /** Set on an upscaled, interpolated copy: the clip it was made from, and how. */
  enhanced?: { source: string; settings: string } | null
}
export interface Shot extends ShotRef {
  blockout: string | null
  clips: Clip[]
}
export interface ProjectState {
  id: string
  title: string
  brief: string
  locked: boolean
  shots: Shot[]
  animatic: string | null
  sheet: string | null
}
export interface MediaFile {
  name: string
  url: string
}
export interface EntityAsset {
  id: string
  name: string
  description: string
  images: MediaFile[]
}
/** Keyed by asset group; `lib/kinds.ts` says which groups exist and what shape each one has. */
export type Assets = Record<string, EntityAsset[] | MediaFile[] | undefined>

export interface Job {
  status: "queued" | "running" | "done" | "error"
  /** Generating and enhancing also name the stage they are in. */
  progress: { done: number; total: number; stage?: string } | null
  log_tail: string
  outputs: {
    animatic?: string | null
    sheet?: string | null
    shots?: { id: string; url: string }[]
    clip?: Clip
  } | null
}
export interface Handoff {
  prompt: string
  files: MediaFile[]
  zip: string | null
}
export interface ProviderField {
  key: string
  label: string
  secret: boolean
  value: string | null
  set: boolean
  /** Saved here ("file"), or from the backend's environment. Null: unset, or the built-in default. */
  source: "file" | "env" | null
}
export interface Provider {
  id: string
  label: string
  kind: "manual" | "local" | "api"
  /** Prompt style it runs on; null when it generates nothing itself. */
  model: string | null
  configured: boolean
  fields: ProviderField[]
}
export interface Settings {
  video_provider: string
  providers: Provider[]
  agent: { configured: boolean; fields: ProviderField[] }
}
export interface ChatRecord {
  role: "user" | "assistant"
  text: string
  tools: { name: string; summary: string }[]
  created: string
  error?: string
}
export interface NewAsset {
  kind: string
  id: string
  name: string
  description: string
  file: File
}

/** `status` is 0 when the request never reached a backend that would answer us. */
export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function errorFrom(res: Response): Promise<ApiError> {
  const text = await res.text().catch(() => "")
  let message = text.slice(0, 300)
  try {
    const { detail } = JSON.parse(text)
    // FastAPI reports invalid fields as a list of { msg, loc }.
    if (Array.isArray(detail)) message = detail.map((d) => d.msg).join(". ")
    else if (typeof detail === "string") message = detail
  } catch {
    // not JSON: the text itself is the best message we have
  }
  return new ApiError(message || `The backend answered ${res.status}`, res.status)
}

const seg = encodeURIComponent

export function createApi(base: string) {
  async function request(path: string, init?: RequestInit): Promise<Response> {
    let res: Response
    try {
      res = await fetch(base + path, init)
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") throw cause
      throw new ApiError("Can't reach the backend.", 0)
    }
    if (!res.ok) throw await errorFrom(res)
    return res
  }
  async function json<T>(method: string, path: string, body?: unknown): Promise<T> {
    const isForm = body instanceof FormData
    const res = await request(path, {
      method,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      headers: body === undefined || isForm ? undefined : { "Content-Type": "application/json" },
    })
    const text = await res.text()
    try {
      return (text ? JSON.parse(text) : undefined) as T
    } catch {
      // e.g. a static host answering /api/* with its index.html
      throw new ApiError("That address answered, but it is not a Studio backend.", 0)
    }
  }
  const project = (p: string) => `/api/projects/${seg(p)}`

  return {
    base,
    /** Absolute URL for a media path. The backend versions them (`?v=`), so a re-render is a new URL. */
    media: (path: string) => (/^(https?:|blob:|data:)/.test(path) ? path : base + path),
    health: () => json<Health>("GET", "/api/health"),
    projects: () => json<ProjectSummary[]>("GET", "/api/projects"),
    createProject: (body: { id: string; title: string; brief: string }) =>
      json<ProjectSummary>("POST", "/api/projects", body),
    state: (p: string) => json<ProjectState>("GET", `${project(p)}/state`),
    saveBrief: (p: string, brief: string) =>
      json<ProjectState>("PUT", `${project(p)}/brief`, { brief }),
    setLocked: (p: string, locked: boolean) =>
      json<ProjectState>("POST", `${project(p)}/lock`, { locked }),

    assets: (p: string) => json<Assets>("GET", `${project(p)}/assets`),
    addAsset: (p: string, asset: NewAsset) => {
      const form = new FormData()
      for (const key of ["kind", "id", "name", "description"] as const) form.set(key, asset[key])
      form.set("file", asset.file)
      return json<Assets>("POST", `${project(p)}/assets`, form)
    },
    deleteAsset: (p: string, kind: string, id: string, name: string) =>
      json<Assets>("DELETE", `${project(p)}/assets/${seg(kind)}/${seg(id)}/${seg(name)}`),
    /** A whole character or environment, with its images. */
    deleteEntity: (p: string, kind: string, id: string) =>
      json<Assets>("DELETE", `${project(p)}/assets/${seg(kind)}/${seg(id)}`),

    render: (p: string, shots?: string[]) =>
      json<{ job: string }>("POST", "/api/render", { project: p, shots, width: 960, height: 540 }),
    job: (id: string) => json<Job>("GET", `/api/jobs/${seg(id)}`),
    handoff: (p: string, shots: string[], model: string) =>
      json<Handoff>("POST", "/api/handoff", { project: p, shots, model }),

    addClip: (p: string, shot: string, clip: { file: File; model: string; note: string }) => {
      const form = new FormData()
      form.set("file", clip.file)
      form.set("model", clip.model)
      form.set("note", clip.note)
      return json<Clip>("POST", `${project(p)}/shots/${seg(shot)}/clips`, form)
    },
    updateClip: (
      p: string,
      shot: string,
      clip: string,
      patch: { verdict: Verdict; note: string }
    ) => json<Clip>("PATCH", `${project(p)}/shots/${seg(shot)}/clips/${seg(clip)}`, patch),
    generate: (p: string, shot: string, body: { provider?: string; prompt?: string }) =>
      json<{ job: string }>("POST", `${project(p)}/shots/${seg(shot)}/generate`, body),
    /** Upscale to 1080p and 60 fps, as a new clip next to the original. */
    enhance: (p: string, shot: string, clip: string) =>
      json<{ job: string }>(
        "POST",
        `${project(p)}/shots/${seg(shot)}/clips/${seg(clip)}/enhance`,
        {}
      ),

    chatHistory: (p: string) => json<ChatRecord[]>("GET", `${project(p)}/chat`),
    async *chat(p: string, message: string, signal: AbortSignal): AsyncGenerator<ChatEvent> {
      const res = await request(`${project(p)}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ message }),
        signal,
      })
      if (!res.body) throw new ApiError("The backend sent an empty reply.", 0)
      yield* readEvents(res.body)
    },

    settings: () => json<Settings>("GET", "/api/settings"),
    saveSettings: (body: { video_provider?: string; values?: Record<string, string> }) =>
      json<Settings>("PUT", "/api/settings", body),
    testProvider: (id: string) =>
      json<{ ok: boolean; message: string }>("POST", `/api/providers/${seg(id)}/test`),
  }
}
export type Api = ReturnType<typeof createApi>

export const FALLBACK = import.meta.env.VITE_BACKEND_URL || "http://localhost:8000"

/** Same origin when the backend serves this page, otherwise the local default. */
export async function detectBackend(): Promise<string> {
  if (import.meta.env.DEV) return FALLBACK
  try {
    const health = await createApi("").health()
    return health?.ok ? "" : FALLBACK
  } catch {
    return FALLBACK
  }
}

/** After a failed request: is something listening there that refuses this page's origin? */
export async function isOriginRefused(base: string): Promise<boolean> {
  try {
    await fetch(`${base}/api/health`, { mode: "no-cors" })
    return new URL(base || location.origin, location.href).origin !== location.origin
  } catch {
    return false
  }
}

/** What is at an address someone typed. "refused": it is there, but won't answer this page's origin. */
export async function probeBackend(base: string): Promise<"ok" | "refused" | "other" | "silent"> {
  try {
    return (await createApi(base).health())?.ok ? "ok" : "other"
  } catch (error) {
    if (error instanceof ApiError && error.status > 0) return "other"
    return (await isOriginRefused(base)) ? "refused" : "silent"
  }
}

const isLocal = (host: string) => ["localhost", "127.0.0.1"].includes(host)
export const isLocalPage = isLocal(location.hostname)

/** Every backend trusts these without STUDIO_ORIGINS: the same list as OFFICIAL in harness/server.py. */
const OFFICIAL_ORIGINS = [
  "https://director-harness.priyanshusah.com",
  "https://director-harness.vercel.app",
]
export const isOfficialPage = OFFICIAL_ORIGINS.includes(location.origin)

/**
 * Chrome asks the visitor before a public page may call localhost. Looking for a backend in the background must
 * not be what triggers that question, so until it has been answered only the Connect button makes the call.
 */
export async function mayProbe(base: string): Promise<boolean> {
  if (isLocalPage || !isLocal(new URL(base).hostname)) return true
  // Chrome 145 renamed the permission; other browsers know neither name and don't ask.
  for (const name of ["loopback-network", "local-network-access"]) {
    try {
      const { state } = await navigator.permissions.query({ name: name as PermissionName })
      return state === "granted"
    } catch {
      // unknown name
    }
  }
  return true
}
