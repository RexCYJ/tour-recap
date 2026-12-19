import React, { useState } from 'react'
import {
  Bus,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  Footprints,
  Minus,
  Plane,
  Ship,
  TrainFront
} from 'lucide-react'
import { TRANSPORT_MODES, TRANSPORT_MODE_LIST } from '@shared/constants/transport'
import type { RouteSegment, TimelineNode, TransportMode } from '@shared/types/project'
import { haversineMeters } from '@shared/utils/geo'
import { computeEffectiveSegmentSec } from '@shared/utils/timelineDuration'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

interface SegmentConnectorProps {
  segment: RouteSegment
  fromNode: TimelineNode
  toNode: TimelineNode
}

const SPEED_PRESETS = [0.25, 0.5, 1, 2, 4]

function renderTransportIcon(mode: TransportMode, className = 'w-3.5 h-3.5'): React.ReactNode {
  switch (mode) {
    case 'plane':
      return <Plane className={className} />
    case 'train':
      return <TrainFront className={className} />
    case 'car':
      return <Car className={className} />
    case 'bus':
      return <Bus className={className} />
    case 'walk':
      return <Footprints className={className} />
    case 'boat':
      return <Ship className={className} />
    case 'none':
      return <Minus className={className} />
  }
}

function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`
  }
  if (meters < 100_000) {
    return `${(meters / 1000).toFixed(1)} km`
  }
  return `${Math.round(meters / 1000)} km`
}

export const SegmentConnector: React.FC<SegmentConnectorProps> = ({
  segment,
  fromNode,
  toNode
}) => {
  const [expanded, setExpanded] = useState(false)
  const globalSpeed = useProjectStore((s) => s.project.canvas.globalSpeedMultiplier)
  const updateSegment = useProjectStore((s) => s.updateSegment)
  const selectedSegmentIds = useUiStore((s) => s.selectedSegmentIds)
  const toggleSegmentSelection = useUiStore((s) => s.toggleSegmentSelection)

  const isMultiSelected = selectedSegmentIds.includes(segment.id)
  const distMeters = haversineMeters(fromNode.coordinate, toNode.coordinate)
  const effectiveSec = computeEffectiveSegmentSec(segment, globalSpeed)
  const meta = TRANSPORT_MODES[segment.transportMode]

  return (
    <div className="pl-5 pr-1 py-0.5 relative">
      {/* Vertical route guide line */}
      <div className="absolute left-7 top-0 bottom-0 w-px bg-slate-800 pointer-events-none" />

      <button
        type="button"
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault()
            toggleSegmentSelection(segment.id)
            return
          }
          setExpanded((v) => !v)
        }}
        title="點擊展開編輯，或按住 Ctrl 複選多個移動方式"
        className={`relative w-full rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] transition-colors cursor-pointer ${
          isMultiSelected
            ? 'border-cyan-500/80 bg-cyan-500/10'
            : 'border-slate-800/80 bg-slate-900/50 hover:bg-slate-900 hover:border-slate-700'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isMultiSelected && (
            <span className="w-3.5 h-3.5 rounded-full bg-cyan-500 text-slate-950 flex items-center justify-center shrink-0">
              <Check className="w-2.5 h-2.5 stroke-[3]" />
            </span>
          )}
          <span className="text-cyan-400 shrink-0">
            {renderTransportIcon(segment.transportMode)}
          </span>
          <span className="font-medium text-slate-200">{meta.label}</span>
          <span className="text-slate-500 font-mono">{formatDistance(distMeters)}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px] text-slate-400">
          {segment.speedMultiplier !== 1 && (
            <span className="px-1 py-0.2 rounded bg-cyan-500/15 text-cyan-300">
              {segment.speedMultiplier}x
            </span>
          )}
          <span>{effectiveSec.toFixed(1)}s</span>
          {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        </div>
      </button>

      {expanded && (
        <div className="relative mt-1 rounded-lg border border-slate-800 bg-slate-950/90 p-2.5 space-y-2.5">
          {/* Transport Mode Picker */}
          <div>
            <div className="text-[10px] text-slate-400 mb-1.5">交通工具（飛機採用大圓高弧線）</div>
            <div className="grid grid-cols-4 gap-1">
              {TRANSPORT_MODE_LIST.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => updateSegment(segment.id, { transportMode: mode.id })}
                  className={`flex flex-col items-center gap-0.5 py-1.5 px-1 rounded border text-[10px] transition-colors cursor-pointer ${
                    segment.transportMode === mode.id
                      ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {renderTransportIcon(mode.id, 'w-3.5 h-3.5')}
                  <span className="truncate max-w-full">{mode.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Base Duration Slider */}
          <div>
            <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
              <span>基礎移動秒數</span>
              <span className="font-mono text-slate-200">{segment.durationSec.toFixed(1)}s</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={10}
              step={0.1}
              value={segment.durationSec}
              onChange={(e) =>
                updateSegment(
                  segment.id,
                  { durationSec: Number(e.target.value) },
                  `seg-duration:${segment.id}`
                )
              }
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Segment Speed Multiplier */}
          <div>
            <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
              <span>區段速度倍率</span>
              <span className="font-mono text-cyan-300">
                {segment.speedMultiplier.toFixed(2)}x（實際 {effectiveSec.toFixed(1)}s）
              </span>
            </div>
            <div className="flex items-center gap-1 mb-1.5">
              {SPEED_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => updateSegment(segment.id, { speedMultiplier: preset })}
                  className={`flex-1 py-0.5 rounded text-[10px] font-mono border cursor-pointer ${
                    Math.abs(segment.speedMultiplier - preset) < 0.01
                      ? 'border-cyan-500/70 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {preset}x
                </button>
              ))}
            </div>
            <input
              type="range"
              min={0.25}
              max={4}
              step={0.05}
              value={segment.speedMultiplier}
              onChange={(e) =>
                updateSegment(
                  segment.id,
                  { speedMultiplier: Number(e.target.value) },
                  `seg-speed:${segment.id}`
                )
              }
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>
        </div>
      )}
    </div>
  )
}
