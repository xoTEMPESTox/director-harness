import { useRef, useState } from "react"
import { PauseIcon, PlayIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"

/** Two clips on one clock. The blockout leads; the clip is nudged back whenever it drifts. */
export function Compare({
  left,
  right,
}: {
  left: { src: string; label: string }
  right: { src: string; label: string }
}) {
  const lead = useRef<HTMLVideoElement>(null)
  const follow = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)

  const align = (tolerance: number) => {
    const [a, b] = [lead.current, follow.current]
    if (!a || !b || !b.duration) return
    const target = Math.min(a.currentTime, b.duration)
    if (Math.abs(b.currentTime - target) > tolerance) b.currentTime = target
  }
  const toggle = () => {
    const [a, b] = [lead.current, follow.current]
    if (!a || !b) return
    if (!a.paused) {
      a.pause()
      b.pause()
      return align(0)
    }
    if (a.ended) a.currentTime = 0
    align(0)
    void Promise.all([a.play(), b.play()]).catch(() => {
      a.pause()
      b.pause()
    })
  }
  const seek = (to: number) => {
    if (!lead.current) return
    lead.current.currentTime = to
    setTime(to)
    align(0)
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-2">
        <Side label={left.label} dot="bg-blockout">
          <video
            ref={lead}
            src={left.src}
            aria-label={left.label}
            muted
            playsInline
            preload="auto"
            className="aspect-video w-full bg-black object-contain"
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => follow.current?.pause()}
            onTimeUpdate={(e) => {
              setTime(e.currentTarget.currentTime)
              if (!e.currentTarget.paused) align(0.12)
            }}
          />
        </Side>
        <Side label={right.label} dot="bg-generated">
          <video
            ref={follow}
            src={right.src}
            aria-label={right.label}
            playsInline
            preload="auto"
            className="aspect-video w-full bg-black object-contain"
            onLoadedMetadata={() => align(0)}
          />
        </Side>
      </div>
      <div className="flex items-center gap-3">
        <Button
          size="icon"
          variant="outline"
          onClick={toggle}
          aria-label={playing ? "Pause both" : "Play both"}
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </Button>
        <Slider
          aria-label="Position"
          min={0}
          max={duration || 1}
          step={1 / 24}
          value={[time]}
          onValueChange={([to]) => seek(to)}
          disabled={!duration}
        />
        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {time.toFixed(1)} / {duration.toFixed(1)} s
        </span>
      </div>
    </div>
  )
}

function Side({ label, dot, children }: { label: string; dot: string; children: React.ReactNode }) {
  return (
    <figure className="overflow-hidden rounded-xl border bg-card">
      {children}
      <figcaption className="flex items-center gap-2 px-3 py-1.5 text-xs">
        <span className={`size-2 shrink-0 rounded-full ${dot}`} aria-hidden />
        <span className="truncate">{label}</span>
      </figcaption>
    </figure>
  )
}
