import { useEffect } from 'react'
import { useUiStore } from '@renderer/store/useUiStore'

/**
 * Drives deterministic timeline playback via requestAnimationFrame.
 * Advances currentTimeSec by elapsed real time (capped per frame to guard tab switches).
 */
export function useTimelinePlayback(totalDurationSec: number): void {
  const isPlaying = useUiStore((s) => s.isPlaying)
  const currentTimeSec = useUiStore((s) => s.currentTimeSec)
  const setIsPlaying = useUiStore((s) => s.setIsPlaying)
  const setCurrentTimeSec = useUiStore((s) => s.setCurrentTimeSec)

  // Keep playhead within valid bounds when nodes/segments/speed change
  useEffect(() => {
    if (totalDurationSec <= 0) {
      if (isPlaying) {
        setIsPlaying(false)
      }
      if (currentTimeSec !== 0) {
        setCurrentTimeSec(0)
      }
      return
    }
    if (currentTimeSec > totalDurationSec) {
      setCurrentTimeSec(totalDurationSec)
      if (isPlaying) {
        setIsPlaying(false)
      }
    }
  }, [totalDurationSec, currentTimeSec, isPlaying, setCurrentTimeSec, setIsPlaying])

  useEffect(() => {
    if (!isPlaying || totalDurationSec <= 0) return

    let rafId = 0
    let lastNow = performance.now()

    const tick = (now: number): void => {
      const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000))
      lastNow = now

      const ui = useUiStore.getState()
      if (!ui.isPlaying) return

      const nextTime = ui.currentTimeSec + dt
      if (nextTime >= totalDurationSec) {
        ui.setCurrentTimeSec(totalDurationSec)
        ui.setIsPlaying(false)
        return
      }

      ui.setCurrentTimeSec(nextTime)
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isPlaying, totalDurationSec])
}
