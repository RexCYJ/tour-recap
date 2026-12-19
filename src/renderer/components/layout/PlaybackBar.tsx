import React, { useMemo } from 'react'
import { LocateFixed, Pause, Play, RotateCcw } from 'lucide-react'
import { buildTimelineSchedule } from '@shared/engine'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

export const PlaybackBar: React.FC = () => {
  const project = useProjectStore((s) => s.project)
  const speed = project.canvas.globalSpeedMultiplier
  const setGlobalSpeedMultiplier = useProjectStore((s) => s.setGlobalSpeedMultiplier)

  const isPlaying = useUiStore((s) => s.isPlaying)
  const setIsPlaying = useUiStore((s) => s.setIsPlaying)
  const currentTimeSec = useUiStore((s) => s.currentTimeSec)
  const setCurrentTimeSec = useUiStore((s) => s.setCurrentTimeSec)
  const cameraControlMode = useUiStore((s) => s.cameraControlMode)
  const seekToTime = useUiStore((s) => s.seekToTime)
  const showToast = useUiStore((s) => s.showToast)

  const hasTimeline = project.nodes.length > 0
  const schedule = useMemo(() => buildTimelineSchedule(project), [project])
  const totalDurationSec = schedule.totalDurationSec

  const handleTogglePlay = (): void => {
    if (!hasTimeline || totalDurationSec <= 0) {
      showToast('請先匯入相片或新增途經點')
      return
    }
    if (isPlaying) {
      setIsPlaying(false)
      return
    }
    if (currentTimeSec >= totalDurationSec - 0.01) {
      setCurrentTimeSec(0)
    }
    setIsPlaying(true)
  }

  const handleSpeedChange = (nextSpeedRaw: number): void => {
    const nextSpeed = Number(Math.max(0.5, Math.min(2.0, nextSpeedRaw)).toFixed(1))
    if (Math.abs(nextSpeed - speed) < 1e-4) return
    const ratio = totalDurationSec > 0 ? currentTimeSec / totalDurationSec : 0
    setGlobalSpeedMultiplier(nextSpeed, 'global-speed')
    const updatedProject = useProjectStore.getState().project
    const nextTotal = buildTimelineSchedule(updatedProject).totalDurationSec
    if (nextTotal > 0) {
      setCurrentTimeSec(ratio * nextTotal)
    }
  }

  const clampedSpeed = Math.max(0.5, Math.min(2.0, speed))

  return (
    <div className="h-14 shrink-0 border-t border-slate-800/90 bg-slate-950/95 px-4 flex items-center gap-3.5 select-none z-10">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleTogglePlay}
          className="h-8 w-8 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-100 transition-colors cursor-pointer"
          title={isPlaying ? '暫停 (Space)' : '播放 (Space)'}
          aria-label={isPlaying ? '暫停' : '播放'}
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={() => {
            if (!hasTimeline) {
              setIsPlaying(false)
              setCurrentTimeSec(0)
              return
            }
            seekToTime(0, { pause: true })
          }}
          className="h-8 w-8 rounded-full hover:bg-slate-800 flex items-center justify-center text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
          title="回到起點"
          aria-label="回到起點"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="text-xs font-mono text-slate-400 w-24 shrink-0 text-center">
        {formatSec(Math.min(currentTimeSec, totalDurationSec))} / {formatSec(totalDurationSec)}
      </div>

      <input
        type="range"
        min={0}
        max={Math.max(0.01, totalDurationSec)}
        step={0.01}
        value={Math.min(currentTimeSec, Math.max(0.01, totalDurationSec))}
        disabled={!hasTimeline}
        onChange={(e) => seekToTime(Number(e.target.value), { pause: true })}
        aria-label="時間軸進度"
        className="flex-1 accent-cyan-400 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      />

      {hasTimeline && cameraControlMode === 'free' && (
        <button
          type="button"
          onClick={() => seekToTime(currentTimeSec, { pause: true })}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-[11px] font-medium text-cyan-300 shrink-0 transition-colors cursor-pointer"
          title="切換回智慧鏡頭跟隨目前時間軸進度"
        >
          <LocateFixed className="w-3 h-3" />
          <span>回到鏡頭</span>
        </button>
      )}

      <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-md px-2.5 py-1 shrink-0">
        <span className="text-[11px] text-slate-400">倍速</span>
        <input
          type="range"
          min={0.5}
          max={2.0}
          step={0.1}
          value={clampedSpeed}
          onChange={(e) => handleSpeedChange(Number(e.target.value))}
          aria-label="全域播放倍速"
          className="w-24 accent-cyan-400 cursor-pointer"
        />
        <button
          type="button"
          onClick={() => handleSpeedChange(1.0)}
          title="點擊重設為 1.0x"
          className="w-9 text-right text-xs font-mono font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
        >
          {clampedSpeed.toFixed(1)}x
        </button>
      </div>
    </div>
  )
}
