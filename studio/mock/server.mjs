/**
 * Dev-only stand-in for the Python backend: the whole API with canned data, in memory.
 *   node mock/server.mjs            port 8787, agent enabled
 *   MOCK_AGENT=0 node mock/server.mjs   as if no Anthropic key were set
 * Every picture and clip is a placeholder from mock/fixtures. To see real ones, put files with the names used below
 * into mock/media (git-ignored), e.g. mock/media/shots/s01.mp4. Uploads are stored there too.
 */
import { createServer } from "node:http"
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs"
import { dirname, extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"

const HERE = dirname(fileURLToPath(import.meta.url))
const MEDIA = join(HERE, "media")
const FIXTURES = join(HERE, "fixtures")
const PORT = Number(process.env.PORT ?? 8787)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const SHOTS = [
  ["s01", "fog gate", 4],
  ["s02", "reveal", 4],
  ["s03", "her line", 5],
  ["f1", "foot to lunge", 3],
  ["f2", "backflip to draw", 2.25],
  ["f3", "dash parry riposte", 5.75],
  ["p1", "rise", 3.75],
  ["p2", "waterfowl and teleport", 4.75],
  ["p3", "bloom", 3.5],
  ["p4", "three moons", 6.5],
  ["e1", "her fall", 4],
  ["e2", "grace", 5],
  ["e3", "the tree", 6],
]
mkdirSync(MEDIA, { recursive: true })

const fileUrl = (name) => `/files/${name}?v=1`
const file = (name) => ({ name: name.split("/").pop(), url: fileUrl(name) })
let clipCount = 0
const clip = (model, name, verdict = "pending", note = "", created = new Date().toISOString()) => ({
  id: `c${++clipCount}`,
  model,
  url: fileUrl(name),
  verdict,
  note,
  created,
})

const malenia = {
  id: "malenia",
  title: "Blade of the hollow tree",
  brief:
    "# Brief\n\nA sci-fi retelling of a duel, about one minute.\n\n- The boss keeps her sword **lowered** until she is attacked.\n- The opening leap is a low, fast lunge with almost no height.\n- Three moons, not two. The third breaks the bloom.\n",
  locked: false,
  shots: SHOTS.map(([id, title, seconds]) => ({
    id,
    title,
    seconds,
    blockout: fileUrl(`shots/${id}.mp4`),
    clips: [],
  })),
  animatic: fileUrl("animatic.mp4"),
  sheet: fileUrl("sheet.png"),
  assets: {
    characters: [
      {
        id: "hero",
        name: "Hero",
        description: "Cyber ninja in a white hat and robe with glowing blue veins",
        images: [file("hero_front.png"), file("hero_back.png")],
      },
      {
        id: "boss",
        name: "Boss",
        description: "Winged helm, red hair, prosthetic arm, dark metal with purple accents",
        images: [file("boss_front.png")],
      },
    ],
    environments: [
      {
        id: "cavern",
        name: "Cavern",
        description: "Under a huge hollow tree, one shaft of sunlight",
        images: [file("arena.png")],
      },
    ],
    reference_videos: [file("reference.mp4")],
  },
  chat: [
    {
      role: "user",
      text: "Her leap in @shot:f1 is too high. Make it a low, fast lunge.",
      tools: [],
      created: "2026-12-23T18:02:00Z",
    },
    {
      role: "assistant",
      text: "The lunge now stays close to the ground: she leans hard forward and covers the distance in **14 frames** instead of 22. The camera is lower too, so her foot digging in still reads.",
      tools: [
        { name: "Read", summary: "projects/malenia/shots.py" },
        { name: "Edit", summary: "projects/malenia/shots.py" },
        { name: "Bash", summary: "python run.py animatic --project malenia --shots f1" },
      ],
      created: "2026-12-23T18:04:00Z",
    },
  ],
}
const shotOf = (project, id) => project.shots.find((s) => s.id === id)
shotOf(malenia, "s01").clips.push(
  clip(
    "Wan 2.2",
    "wan_s01.mp4",
    "bad",
    "Follows the camera, but reads as a textured blockout.",
    "2026-12-23T15:10:00Z"
  )
)
shotOf(malenia, "s03").clips.push(
  clip(
    "Wan 2.2, no control",
    "wan_s03_free.mp4",
    "bad",
    "Best character so far, ignores the camera.",
    "2026-12-23T16:00:00Z"
  ),
  clip(
    "Wan 2.2, 4 steps",
    "wan_s03_4.mp4",
    "good",
    "Camera and pose match. Cape is a slab.",
    "2026-12-23T16:30:00Z"
  ),
  clip("Wan 2.2, 20 steps", "wan_s03_20.mp4", "pending", "", "2026-12-23T17:20:00Z")
)

const projects = new Map([["malenia", malenia]])
const jobs = new Map()
let renders = 1
/** A re-render changes the version in the URL, like the real backend's file times do. */
function rendered(project, ids) {
  renders++
  const fresh = (url, fallback) => `${(url ?? `/files/${fallback}`).split("?")[0]}?v=${renders}`
  for (const shot of project.shots)
    if (ids.includes(shot.id)) shot.blockout = fresh(shot.blockout, "shots/s01.mp4")
  project.animatic = fresh(project.animatic, "animatic.mp4")
  project.sheet = fresh(project.sheet, "sheet.png")
}
const uploads = new Map()
const values = {
  COMFY_URL: "http://127.0.0.1:8188",
  FAL_KEY: "",
  ANTHROPIC_API_KEY: process.env.MOCK_AGENT === "0" ? "" : "set",
}
let videoProvider = "manual"

const settings = () => {
  const field = (key, label, secret) => ({
    key,
    label,
    secret,
    value: secret ? null : values[key],
    set: Boolean(values[key]),
    source: values[key] ? "file" : null,
  })
  return {
    video_provider: videoProvider,
    providers: [
      {
        id: "manual",
        label: "Manual handoff",
        kind: "manual",
        model: null,
        configured: true,
        fields: [],
      },
      {
        id: "comfyui",
        label: "ComfyUI, Wan 2.2 Fun Control",
        kind: "local",
        model: "wan",
        configured: Boolean(values.COMFY_URL),
        fields: [field("COMFY_URL", "ComfyUI address", false)],
      },
      {
        id: "fal",
        label: "fal.ai, Seedance 2.6 (paid)",
        kind: "api",
        model: "seedance",
        configured: Boolean(values.FAL_KEY),
        fields: [field("FAL_KEY", "fal.ai API key", true)],
      },
    ],
    agent: {
      id: "agent",
      label: "Chat agent (Claude)",
      kind: "agent",
      model: null,
      configured: Boolean(values.ANTHROPIC_API_KEY),
      fields: [field("ANTHROPIC_API_KEY", "Anthropic API key", true)],
    },
  }
}
const summary = ({ id, title, shots }) => ({
  id,
  title,
  shots: shots.map(({ id, title, seconds }) => ({ id, title, seconds })),
})
const stateOf = ({ id, title, brief, locked, shots, animatic, sheet }) => ({
  id,
  title,
  brief,
  locked,
  shots,
  animatic,
  sheet,
})

const HANDOFF = (project, shots, model) =>
  `Use ${model === "wan" ? "the control video" : "@Video 1"} as the layout and camera plan for ${shots.length === 1 ? "one continuous shot" : `${shots.length} shots cut together`}: keep its composition, character positions, shot length, order of events and overall camera path, but treat it as a rough animatic, not as final animation. Take all appearance, materials and lighting from the images.\n\nThe blue figure is the character in @Image 1: ${project.assets.characters[0]?.description ?? "the hero"}.\n\nThe pink figure is the character in @Image 2: ${project.assets.characters[1]?.description ?? "the boss"}.\n\nImprove on the animatic: natural, weighted human movement, a cinematic camera with gentle handheld drift. No subtitles or on-screen text.`

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** `line` gives the log line of step n; `stages` names the steps, as generating does. */
function startJob(total, line, finish, stages) {
  const id = `job${jobs.size + 1}`
  const job = { status: "queued", progress: { done: 0, total }, log_tail: "", outputs: null }
  jobs.set(id, job)
  void (async () => {
    await sleep(400)
    job.status = "running"
    for (let n = 0; n < total; n++) {
      if (stages) job.progress = { done: n, total, stage: stages[n] }
      job.log_tail += line(n) + "\n"
      await sleep(Math.min(700, 5000 / total))
      job.progress = { ...job.progress, done: n + 1 }
    }
    job.outputs = finish()
    job.status = "done"
  })()
  return { job: id }
}

const REPLY = [
  "I'll check the shot first, then change the staging.\n\n",
  "She now keeps the sword **lowered** until the first strike, and only lifts her head for the line:\n\n",
  "- head comes up over 18 frames\n- sword arm stays still\n- the camera push starts 6 frames later\n\n",
  "Have a look at the new render. If the head move is too slow, tell me how many frames you want.",
]
async function chat(project, message, send, closed) {
  const say = async (text) => {
    for (const word of text.match(/\S+\s*|\s+/g)) {
      if (closed()) return
      send({ type: "text", text: word })
      await sleep(25)
    }
  }
  const mentioned = [...message.matchAll(/@shot:(\w+)/g)]
    .map((m) => m[1])
    .filter((id) => shotOf(project, id))
  const shots = mentioned.length ? mentioned : [project.shots[0]?.id ?? "s01"]
  const tools = []
  const tool = async (name, summary, ms) => {
    tools.push({ name, summary })
    send({ type: "tool", name, summary })
    await sleep(ms)
  }
  let text = ""
  if (/handoff|prompt/i.test(message)) {
    await tool(
      "Bash",
      `python run.py handoff --project ${project.id} --shots ${shots.join(",")} --model seedance`,
      700
    )
    send({ type: "state" })
    text = `The package for ${shots.join(", ")} is ready. Attach the files in the order shown, then paste the prompt.`
    await say(text)
  } else {
    await say(REPLY[0])
    await tool("Read", `projects/${project.id}/shots.py`, 500)
    await tool("Edit", `projects/${project.id}/shots.py`, 700)
    send({ type: "state" })
    if (project.locked) {
      text =
        "The blockout is locked, so I left the staging alone. Unlock it if you want this change."
      await say(text)
    } else {
      await tool(
        "Bash",
        `python run.py animatic --project ${project.id} --shots ${shots.join(",")}`,
        1500
      )
      rendered(project, shots)
      send({ type: "state" })
      text = REPLY.slice(1).join("")
      await say(text)
    }
  }
  project.chat.push(
    { role: "user", text: message, tools: [], created: new Date().toISOString() },
    { role: "assistant", text, tools, created: new Date().toISOString() }
  )
  send({ type: "done" })
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = Buffer.concat(chunks)
  const type = req.headers["content-type"] ?? ""
  if (type.startsWith("multipart/form-data"))
    return Object.fromEntries(
      await new Response(body, { headers: { "content-type": type } }).formData()
    )
  return body.length ? JSON.parse(body.toString()) : {}
}
async function store(upload) {
  const name = `up${uploads.size + 1}${extname(upload.name)}`
  uploads.set(name, true)
  writeFileSync(join(MEDIA, name), Buffer.from(await upload.arrayBuffer()))
  return fileUrl(name)
}

const GROUPS = {
  character: "characters",
  environment: "environments",
  reference_video: "reference_videos",
}
const routes = {
  "GET /api/health": () => ({
    ok: true,
    blender: "4.5.1",
    ffmpeg: true,
    version: "mock",
    agent: Boolean(values.ANTHROPIC_API_KEY),
    agent_reason: values.ANTHROPIC_API_KEY ? null : "no_key",
  }),
  "GET /api/projects": () => [...projects.values()].map(summary),
  "POST /api/projects": (_, { id, title, brief }) => {
    if (!/^[a-z0-9_-]+$/.test(id ?? ""))
      throw new HttpError(400, "Project ids use a-z, 0-9, _ and -")
    if (projects.has(id)) throw new HttpError(400, `Project ${id} already exists.`)
    const project = {
      id,
      title,
      brief,
      locked: false,
      // The real backend starts a project from projects/demo.
      shots: ["walk in", "lunge", "parry", "spell"].map((title, n) => ({
        id: `d${n + 1}`,
        title,
        seconds: 2,
        blockout: null,
        clips: [],
      })),
      animatic: null,
      sheet: null,
      chat: [],
      assets: { characters: [], environments: [], reference_videos: [] },
    }
    projects.set(id, project)
    return summary(project)
  },
  "GET /api/projects/:p/state": ({ project }) => stateOf(project),
  "PUT /api/projects/:p/brief": ({ project }, { brief }) => (
    (project.brief = brief),
    stateOf(project)
  ),
  "POST /api/projects/:p/lock": ({ project }, { locked }) => (
    (project.locked = locked),
    stateOf(project)
  ),
  "GET /api/projects/:p/assets": ({ project }) => project.assets,
  "POST /api/projects/:p/assets": async (
    { project },
    { kind, id, name, description, file: upload }
  ) => {
    const list = project.assets[GROUPS[kind]]
    if (!list) throw new HttpError(400, `Unknown kind ${kind}`)
    const stored = { name: upload.name, url: await store(upload) }
    if (kind === "reference_video") list.push(stored)
    else {
      const known = list.find((a) => a.id === id)
      if (known) known.images.push(stored)
      else list.push({ id, name, description, images: [stored] })
    }
    return project.assets
  },
  "DELETE /api/projects/:p/assets/:kind/:id/:name": ({ project, kind, id, name }) => {
    const group = GROUPS[kind]
    if (kind === "reference_video")
      project.assets[group] = project.assets[group].filter((f) => f.name !== name)
    else
      for (const a of project.assets[group])
        if (a.id === id) a.images = a.images.filter((i) => i.name !== name)
    return project.assets
  },
  "DELETE /api/projects/:p/assets/:kind/:id": ({ project, kind, id }) => {
    const group = GROUPS[kind]
    if (!project.assets[group]?.some((a) => a.id === id))
      throw new HttpError(404, `No ${kind} ${id}`)
    project.assets[group] = project.assets[group].filter((a) => a.id !== id)
    return project.assets
  },
  "POST /api/render": (_, { project: p, shots }) => {
    const project = projects.get(p)
    if (project.locked)
      throw new HttpError(409, "The blockout is locked. Unlock it to render again.")
    const ids = shots?.length ? shots : project.shots.map((s) => s.id)
    if (!ids.length) throw new HttpError(400, "This project has no shots yet")
    return startJob(
      ids.length,
      (n) => `rendered ${ids[n]}`,
      () => {
        rendered(project, ids)
        return {
          animatic: project.animatic,
          sheet: project.sheet,
          shots: ids.map((id) => ({ id, url: shotOf(project, id).blockout })),
        }
      }
    )
  },
  "GET /api/jobs/:id": ({ id }) => jobs.get(id) ?? fail(404, "No such job"),
  "POST /api/handoff": async (_, { project: p, shots, model }) => {
    if ([...jobs.values()].some((job) => job.status === "running"))
      throw new HttpError(409, "A render is running. Try again when it is done.")
    await sleep(700)
    const project = projects.get(p)
    return {
      prompt: HANDOFF(project, shots, model),
      files: [
        file("previs_4s.mp4"),
        file("hero_back.png"),
        file("boss_front.png"),
        file("arena.png"),
      ],
      zip: "/files/previs_4s.mp4",
    }
  },
  "POST /api/projects/:p/shots/:s/clips": async ({ project, s }, { file: upload, model, note }) => {
    const created = { ...clip(model, "", "pending", note), url: await store(upload) }
    shotOf(project, s).clips.push(created)
    return created
  },
  "PATCH /api/projects/:p/shots/:s/clips/:id": ({ project, s, id }, patch) =>
    Object.assign(
      shotOf(project, s).clips.find((c) => c.id === id) ?? fail(404, "No such clip"),
      patch
    ),
  "POST /api/projects/:p/shots/:s/generate": ({ project, s }, { provider = videoProvider }) => {
    if (!project.locked) throw new HttpError(400, "Lock the blockout first")
    if (provider === "manual") throw new HttpError(400, "Manual handoff does not generate")
    if (!shotOf(project, s).blockout) throw new HttpError(400, `Render ${s} first`)
    const lines = ["building the package", `queued at ${provider}`, "sampling", "fetching the clip"]
    return startJob(
      lines.length,
      (n) => lines[n],
      () => {
        const made = clip(
          provider === "fal" ? "Seedance (fal)" : "Wan 2.2 (ComfyUI)",
          "wan_s02.mp4"
        )
        shotOf(project, s).clips.push(made)
        return { clip: made }
      },
      ["package", "queued", "sampling", "saving"]
    )
  },
  "POST /api/projects/:p/shots/:s/clips/:id/enhance": ({ project, s, id }) => {
    const source = shotOf(project, s).clips.find((c) => c.id === id) ?? fail(404, "No such clip")
    if (source.enhanced) throw new HttpError(400, "That clip is already enhanced.")
    const lines = ["1 upscaling jobs queued in ComfyUI", "upscaling 1 of 1", "interpolating 1 of 1"]
    return startJob(
      lines.length,
      (n) => lines[n],
      () => {
        const made = {
          ...clip(source.model, "wan_s02.mp4"),
          enhanced: {
            source: id,
            settings: "SeedVR2 7B, 832x480 to 1872x1080; RIFE 4.26, 16 to 60 fps",
          },
        }
        shotOf(project, s).clips.push(made)
        return { clip: made }
      },
      ["queued", "upscaling", "interpolating"]
    )
  },
  "GET /api/projects/:p/chat": ({ project }) => project.chat,
  "GET /api/settings": settings,
  "PUT /api/settings": (_, body) => {
    if (body.video_provider) videoProvider = body.video_provider
    Object.assign(values, body.values)
    return settings()
  },
  "POST /api/providers/:id/test": async ({ id }) => {
    await sleep(600)
    if (id === "manual") return { ok: true, message: "Nothing to set up" }
    if (id === "fal")
      return values.FAL_KEY
        ? { ok: true, message: "Key accepted" }
        : { ok: false, message: "Add a key first" }
    return { ok: true, message: `ComfyUI 0.49.3 at ${values.COMFY_URL}` }
  },
}
function fail(status, message) {
  throw new HttpError(status, message)
}
const table = Object.entries(routes).map(([key, handler]) => {
  const [method, path] = key.split(" ")
  return { method, handler, pattern: new RegExp(`^${path.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`) }
})

const TYPES = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
}
const placeholder = (path) =>
  extname(path) !== ".mp4" ? "image.png" : path.startsWith("wan_") ? "clip.mp4" : "blockout.mp4"
function sendFile(req, res, path) {
  let full = normalize(join(MEDIA, path))
  if (!full.startsWith(MEDIA)) return res.writeHead(404).end()
  if (!existsSync(full)) full = join(FIXTURES, placeholder(path))
  const size = statSync(full).size
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "")
  const start = range ? Number(range[1]) : 0
  const end = range?.[2] ? Number(range[2]) : size - 1
  res.writeHead(range ? 206 : 200, {
    "Content-Type": TYPES[extname(full)] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Content-Length": end - start + 1,
    ...(range && { "Content-Range": `bytes ${start}-${end}/${size}` }),
  })
  createReadStream(full, { start, end }).pipe(res)
}

createServer(async (req, res) => {
  const path = decodeURI(new URL(req.url, "http://mock").pathname)
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin ?? "*")
  res.setHeader("Access-Control-Allow-Headers", "content-type")
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE")
  if (req.method === "OPTIONS") return res.writeHead(204).end()
  if (path.startsWith("/files/")) return sendFile(req, res, path.slice(7))
  const reply = (status, body) =>
    res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body))
  try {
    const body = req.method === "GET" ? {} : await readBody(req)
    const p = /^\/api\/projects\/([^/]+)/.exec(path)?.[1]
    const project = p && (projects.get(p) ?? fail(404, `No project called ${p}`))
    if (project && req.method === "POST" && path.endsWith("/chat")) {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" })
      await chat(
        project,
        body.message,
        (event) => res.write(`data: ${JSON.stringify(event)}\n\n`),
        () => res.destroyed
      )
      return res.end()
    }
    for (const { method, pattern, handler } of table) {
      const match = method === req.method && pattern.exec(path)
      if (match) return reply(200, await handler({ ...match.groups, project }, body))
    }
    reply(404, { detail: `No route ${req.method} ${path}` })
  } catch (error) {
    reply(error.status ?? 500, { detail: error.message })
  }
}).listen(PORT, () => console.log(`mock backend on http://localhost:${PORT}`))
