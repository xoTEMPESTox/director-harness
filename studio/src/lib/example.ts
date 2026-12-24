/** The example project shown while no backend is connected: the same Api, answered from files in docs/assets. */
import type { Api, Assets, ChatRecord, Handoff, ProjectState, Settings } from "@/lib/api"
import { SITE_ROOT } from "@/lib/site"

interface ExampleData {
  state: ProjectState
  assets: Assets
  chat: ChatRecord[]
  settings: Settings
  /** The package of each shot, as `run.py handoff --model wan` built it. */
  handoffs: Record<string, Handoff>
}

/** Thrown by everything the example can't do. `useAction` answers it with the connect dialog. */
export class NeedsBackendError extends Error {
  constructor() {
    super("This needs your local backend.")
  }
}

const load = async () => (await import("@/example/malenia.json")).default as unknown as ExampleData
const needsBackend = async (): Promise<never> => {
  throw new NeedsBackendError()
}

export function createExampleApi(): Api {
  return {
    base: "example",
    media: (path) => `${SITE_ROOT}assets/${path}`,
    health: async () => ({
      ok: true,
      blender: null,
      ffmpeg: false,
      version: "example",
      agent: true, // shows the chat as it is with a key; sending asks for a backend
      agent_reason: null,
    }),
    projects: async () => {
      const { id, title, shots } = (await load()).state
      return [{ id, title, shots }]
    },
    state: async () => (await load()).state,
    assets: async () => (await load()).assets,
    chatHistory: async () => (await load()).chat,
    settings: async () => (await load()).settings,
    handoff: async (_, [shot], model) => {
      const saved = (await load()).handoffs[shot]
      return model === "wan" && saved ? saved : needsBackend()
    },

    createProject: needsBackend,
    saveBrief: needsBackend,
    setLocked: needsBackend,
    addAsset: needsBackend,
    deleteAsset: needsBackend,
    deleteEntity: needsBackend,
    render: needsBackend,
    job: needsBackend,
    addClip: needsBackend,
    updateClip: needsBackend,
    generate: needsBackend,
    enhance: needsBackend,
    // eslint-disable-next-line require-yield -- it has nothing to stream
    async *chat() {
      throw new NeedsBackendError()
    },
    saveSettings: needsBackend,
    testProvider: needsBackend,
  }
}
