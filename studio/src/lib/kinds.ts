/**
 * What the Studio can hold. Every reference section, upload form, @-mention category and clip viewer is
 * generated from these lists, so a new kind of media is a new entry here and nothing else.
 *
 * Adding audio later, once the backend stores it:
 *   ASSET_KINDS  { kind: "audio", group: "audio", shape: "files", ..., accept: AUDIO, Viewer: AudioPlayer }
 *   CLIP_KINDS   { kind: "audio", accept: AUDIO, icon: AudioLinesIcon, Viewer: AudioPlayer }
 * AudioPlayer already ships in components/assistant-ui/elements/media-player.tsx.
 */
import type { ComponentType, FC } from "react"
import { ClapperboardIcon, FilmIcon, MountainIcon, UserRoundIcon } from "lucide-react"

import { ImageViewer, VideoViewer, type ViewerProps } from "@/components/media"
import type { Assets, EntityAsset, MediaFile } from "@/lib/api"

export type Accept = Record<string, string[]>
export type Icon = FC<{ className?: string }>

const IMAGE: Accept = { "image/*": [".png", ".jpg", ".jpeg", ".webp"] }
const VIDEO: Accept = { "video/*": [".mp4", ".mov", ".webm"] }

export interface AssetKind {
  /** `kind` in the assets API. */
  kind: string
  /** Key of this kind's list in GET /assets. */
  group: string
  /** "entities" have a name, a description and several files; "files" are a plain list. */
  shape: "entities" | "files"
  title: string
  singular: string
  hint: string
  accept: Accept
  icon: Icon
  /** Prefix of its @-mention: `@char:hero`. */
  mention: string
  Viewer: ComponentType<ViewerProps>
}

export const ASSET_KINDS: AssetKind[] = [
  {
    kind: "character",
    group: "characters",
    shape: "entities",
    title: "Characters",
    singular: "character",
    hint: "One clean view per image works better than a full sheet.",
    accept: IMAGE,
    icon: UserRoundIcon,
    mention: "char",
    Viewer: ImageViewer,
  },
  {
    kind: "environment",
    group: "environments",
    shape: "entities",
    title: "Arena",
    singular: "environment",
    hint: "Where it happens: mood, materials and light.",
    accept: IMAGE,
    icon: MountainIcon,
    mention: "env",
    Viewer: ImageViewer,
  },
  {
    kind: "reference_video",
    group: "reference_videos",
    shape: "files",
    title: "Reference video",
    singular: "reference video",
    hint: "The motion and camera the blockout should follow.",
    accept: VIDEO,
    icon: FilmIcon,
    mention: "ref",
    Viewer: VideoViewer,
  },
]

export interface ClipKind {
  kind: string
  accept: Accept
  icon: Icon
  Viewer: ComponentType<ViewerProps>
}
export const CLIP_KINDS: ClipKind[] = [
  { kind: "video", accept: VIDEO, icon: ClapperboardIcon, Viewer: VideoViewer },
]
export const CLIP_ACCEPT: Accept = Object.assign({}, ...CLIP_KINDS.map((k) => k.accept))

/** Which clip kind a file is, by extension; the first kind when the URL doesn't say. */
export function clipKindOf(url: string): ClipKind {
  const path = url.split(/[?#]/)[0].toLowerCase()
  return (
    CLIP_KINDS.find((k) =>
      Object.values(k.accept)
        .flat()
        .some((ext) => path.endsWith(ext))
    ) ?? CLIP_KINDS[0]
  )
}

/** One reference, whatever its kind: plain files become items with a single file. */
export interface AssetItem {
  id: string
  name: string
  description: string
  files: MediaFile[]
}
export function itemsOf(assets: Assets | undefined, kind: AssetKind): AssetItem[] {
  const list = assets?.[kind.group] ?? []
  return kind.shape === "entities"
    ? (list as EntityAsset[]).map(({ id, name, description, images }) => ({
        id,
        name,
        description,
        files: images,
      }))
    : (list as MediaFile[]).map((file) => ({
        id: file.name,
        name: file.name,
        description: "",
        files: [file],
      }))
}

/** First kind that takes this file, for files dropped on the composer. */
export function kindsFor(file: File): AssetKind[] {
  return ASSET_KINDS.filter((k) =>
    Object.keys(k.accept).some((mime) => file.type.startsWith(mime.replace("*", "")))
  )
}
export const acceptString = (accept: Accept) =>
  Object.entries(accept)
    .flatMap(([mime, exts]) => [mime, ...exts])
    .join(",")

/** Prompt styles POST /handoff knows. Hints are what the project's trials showed. */
export const HANDOFF_MODELS = [
  { id: "seedance", label: "Seedance", hint: "Takes the blockout and images together" },
  { id: "gemini", label: "Gemini", hint: "Holds the looks, drifts from the camera" },
  { id: "wan", label: "Wan", hint: "Follows the camera to the letter, runs locally" },
]
