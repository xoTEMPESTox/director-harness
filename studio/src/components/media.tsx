import { useState, type ReactNode } from "react"
import { ImageOffIcon, PlusIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export interface ViewerProps {
  src: string
  label: string
  className?: string
}

function Missing({ label, className }: { label: string; className?: string }) {
  return (
    <div
      className={cn(
        "flex size-full min-h-10 flex-col items-center justify-center gap-1 bg-muted p-1 text-center text-xs text-muted-foreground",
        className
      )}
    >
      <ImageOffIcon className="size-4" />
      <span className="sr-only">{label} could not be loaded</span>
    </div>
  )
}

/** Remembers which URL failed, so a new URL gets a fresh try. */
function useBroken(src: string) {
  const [broken, setBroken] = useState<string | null>(null)
  return [broken === src, () => setBroken(src)] as const
}

export function ImageViewer({ src, label, className }: ViewerProps) {
  const [broken, onError] = useBroken(src)
  if (broken) return <Missing label={label} className={className} />
  return <img src={src} alt={label} className={cn("object-contain", className)} onError={onError} />
}

export function VideoViewer({ src, label, className }: ViewerProps) {
  const [broken, onError] = useBroken(src)
  if (broken) return <Missing label={label} className={className} />
  return (
    <video
      key={src}
      src={src}
      aria-label={label}
      controls
      playsInline
      preload="metadata"
      className={cn("bg-black object-contain", className)}
      onError={onError}
    />
  )
}

/** Still frame of a clip, used as its thumbnail. */
export function VideoThumb({ src, className }: { src: string; className?: string }) {
  const [broken, onError] = useBroken(src)
  if (broken) return <Missing label="Preview" className={className} />
  return (
    <video
      src={`${src}#t=0.5`}
      muted
      playsInline
      preload="metadata"
      aria-hidden
      tabIndex={-1}
      className={cn("pointer-events-none bg-black object-cover", className)}
      onError={onError}
    />
  )
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn("text-sm font-medium", className)}>{children}</h2>
}

/** Stands in for a section that is still empty, and starts filling it. */
export function AddTile({
  title,
  hint,
  onClick,
}: {
  title: string
  hint: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-start gap-3 rounded-xl border border-dashed p-3 text-start text-sm transition-colors outline-none hover:bg-accent/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
        <PlusIcon className="size-4" />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="font-medium">{title}</span>
        <span className="text-pretty text-muted-foreground">{hint}</span>
      </span>
    </button>
  )
}
