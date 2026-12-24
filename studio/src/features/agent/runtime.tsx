/** The adapter between our chat endpoint and assistant-ui. The thread UI itself is the library's. */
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
  AssistantRuntimeProvider,
  useAui,
  useExternalStoreRuntime,
  type AppendMessage,
  type AttachmentAdapter,
} from "@assistant-ui/react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { useUpload } from "@/features/references/upload"
import {
  queries,
  useApi,
  useHealth,
  useNeedsBackend,
  useProjectCache,
  useProjectId,
  useProjectState,
} from "@/lib/backend"
import {
  addCard,
  applyEvent,
  cardFromTool,
  cardsFromChange,
  messagesFromHistory,
  toThreadMessage,
  type ChatMessage,
} from "@/lib/chat"
import { ASSET_KINDS, acceptString, kindsFor } from "@/lib/kinds"
import { suggestionsFor } from "@/features/agent/suggestions"

const HistoryContext = createContext<{ error: Error | null; retry: () => void }>({
  error: null,
  retry: () => {},
})
export const useChatHistoryStatus = () => useContext(HistoryContext)

export function AgentRuntime({ children }: { children: ReactNode }) {
  const api = useApi()
  const projectId = useProjectId()
  const { data: state } = useProjectState()
  const cache = useProjectCache()
  const client = useQueryClient()
  const agentReady = useHealth().data?.agent ?? false
  const history = useQuery(queries.chat(api, projectId))
  const attachments = useUploadAdapter()
  const needsBackend = useNeedsBackend()

  const shotIds = useMemo(() => state?.shots.map((s) => s.id) ?? [], [state])
  /** Messages of this session; history stays in the query cache and comes first. */
  const [session, setSession] = useState<ChatMessage[]>([])
  const [isRunning, setRunning] = useState(false)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const messages = useMemo(
    () => [...messagesFromHistory(history.data ?? [], shotIds), ...session],
    [history.data, shotIds, session]
  )

  async function send(text: string, images: ChatMessage["images"]) {
    const created = new Date().toISOString()
    const replyId = crypto.randomUUID()
    const update = (change: (message: ChatMessage) => ChatMessage) =>
      setSession((all) => all.map((m) => (m.id === replyId ? change(m) : m)))
    setSession((all) => [
      ...all,
      { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }], images, created },
      { id: replyId, role: "assistant", parts: [], created },
    ])
    setRunning(true)
    const controller = new AbortController()
    abort.current = controller
    /** Tools whose result card waits until the backend says the project changed. */
    let pending: { name: string; summary: string }[] = []

    const showResults = async () => {
      const before = cache.get()
      client.removeQueries({ queryKey: [api.base, "project", projectId, "handoff"] })
      const after = await cache.refetch()
      void client.invalidateQueries({ queryKey: queries.assets(api, projectId).queryKey })
      const ids = after.shots.map((s) => s.id)
      const cards = [
        ...pending.map((tool) => cardFromTool(tool, ids, true)).filter((card) => card !== null),
        ...cardsFromChange(before, after),
      ]
      pending = []
      update((m) => cards.reduce(addCard, m))
    }

    try {
      for await (const event of api.chat(projectId, text, controller.signal)) {
        if (event.type === "tool") pending.push(event)
        update((m) => applyEvent(m, event))
        if (event.type === "state") await showResults()
        if (event.type === "done") break
      }
      if (pending.some((tool) => cardFromTool(tool, shotIds, true))) await showResults()
    } catch (error) {
      if (controller.signal.aborted)
        update((m) => ({ ...applyEvent(m, { type: "done" }), stopped: true }))
      else update((m) => applyEvent(m, { type: "error", message: (error as Error).message }))
      // Whatever the agent finished before the interruption is still on disk.
      void cache.refresh()
    } finally {
      setRunning(false)
    }
  }

  const runtime = useExternalStoreRuntime<ChatMessage>({
    messages,
    convertMessage: toThreadMessage,
    isRunning,
    isLoading: history.isPending,
    isDisabled: !agentReady,
    onNew: async (message): Promise<void> => {
      const { text, images } = readComposed(message)
      // Sending emptied the box; put the message back so closing the dialog loses nothing.
      if (needsBackend()) runtime.thread.composer.setText(text)
      else if (text) await send(text, images)
    },
    onCancel: async () => abort.current?.abort(),
    suggestions: state ? suggestionsFor(state) : [],
    adapters: { attachments },
  })

  const { error, refetch } = history
  const historyStatus = useMemo(() => ({ error, retry: () => void refetch() }), [error, refetch])
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <HistoryContext value={historyStatus}>{children}</HistoryContext>
    </AssistantRuntimeProvider>
  )
}

/** Attached files are project references by now, so they reach the agent as mentions. */
function readComposed(message: AppendMessage) {
  const text = message.content.map((part) => (part.type === "text" ? part.text : "")).join("")
  const files = message.attachments ?? []
  const mentions = files.map((a) => a.name).filter((mention) => !text.includes(mention))
  return {
    text: [text.trim(), ...mentions].filter(Boolean).join(" "),
    images: files.flatMap((a) =>
      (a.content ?? []).flatMap((part) =>
        part.type === "image" ? [{ name: a.name, url: part.image }] : []
      )
    ),
  }
}

/**
 * The chat endpoint takes text only. A file attached in the composer is therefore uploaded as a project
 * reference first (the form asks what it shows) and goes along as its @-mention.
 */
function useUploadAdapter(): AttachmentAdapter {
  const upload = useUpload()
  return useMemo(
    () => ({
      accept: ASSET_KINDS.map((k) => acceptString(k.accept)).join(","),
      async *add({ file }) {
        const kinds = kindsFor(file)
        const mention = kinds.length ? await upload({ kinds, files: [file] }) : null
        if (!mention) return
        yield {
          id: crypto.randomUUID(),
          type: file.type.startsWith("image/") ? "image" : "file",
          name: mention,
          contentType: file.type,
          file,
          status: { type: "requires-action", reason: "composer-send" },
        }
      },
      async send(attachment) {
        return {
          ...attachment,
          status: { type: "complete" },
          content:
            attachment.type === "image"
              ? [{ type: "image", image: URL.createObjectURL(attachment.file) }]
              : [],
        }
      },
      // Taking it off the message keeps the reference in the project.
      async remove() {},
    }),
    [upload]
  )
}

/** Adds a mention to the message being written. */
export function useInsertMention() {
  const aui = useAui()
  return useCallback(
    (mention: string) => {
      const composer = aui.composer()
      const { text } = composer.getState()
      composer.setText(`${text}${text && !/\s$/.test(text) ? " " : ""}${mention} `)
    },
    [aui]
  )
}
