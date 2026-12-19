import React, { useState } from 'react'
import {
  Bus,
  Car,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  Footprints,
  Minus,
  Plane,
  RefreshCw,
  RotateCcw,
  Ship,
  TrainFront,
  Trash2,
  X
} from 'lucide-react'
import { TRANSPORT_MODE_LIST } from '@shared/constants/transport'
import type { TransportMode } from '@shared/types/project'
import { haversineMeters } from '@shared/utils/geo'
import {
  getOriginalNodeCoordinate,
  localDateTimeInputToIso
} from '@shared/utils/timelineOps'
import { runReverseGeocodeForNodes } from '@renderer/services/photoWorkflow'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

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

export const BatchNodesPanel: React.FC = () => {
  const nodes = useProjectStore((s) => s.project.nodes)
  const photos = useProjectStore((s) => s.project.photos)
  const updateNodesBatch = useProjectStore((s) => s.updateNodesBatch)
  const resetNodesCoordinateBatch = useProjectStore((s) => s.resetNodesCoordinateBatch)
  const deleteNodesBatch = useProjectStore((s) => s.deleteNodesBatch)

  const selectedNodeIds = useUiStore((s) => s.selectedNodeIds)
  const selectAllNodes = useUiStore((s) => s.selectAllNodes)
  const clearMultiSelection = useUiStore((s) => s.clearMultiSelection)
  const mapPickMode = useUiStore((s) => s.mapPickMode)
  const setMapPickMode = useUiStore((s) => s.setMapPickMode)
  const showToast = useUiStore((s) => s.showToast)

  const [placeInput, setPlaceInput] = useState('')
  const [timeInput, setTimeInput] = useState('')
  const [dwellInput, setDwellInput] = useState('2.0')

  const selectedNodes = nodes.filter((n) => selectedNodeIds.includes(n.id))
  if (selectedNodes.length < 2) return null

  const hasRestorableNode = selectedNodes.some((node) => {
    const orig = getOriginalNodeCoordinate(node, photos)
    return orig !== null && haversineMeters(node.coordinate, orig) >= 0.5
  })

  const hasAnyPhotoCluster = selectedNodes.some(
    (node) => node.type === 'photo-cluster' && node.photoIds.length > 0
  )

  const isBatchMoving = mapPickMode?.kind === 'move-nodes-batch'

  const handleApplyPlaceName = (): void => {
    const trimmed = placeInput.trim()
    if (!trimmed) return
    updateNodesBatch(
      selectedNodeIds,
      { placeName: trimmed },
      `批次修改 ${selectedNodes.length} 個地名`
    )
    showToast(`已套用地名「${trimmed}」至 ${selectedNodes.length} 個節點`)
  }

  const handleBatchReGeocode = (): void => {
    const ids = selectedNodes.map((n) => n.id)
    for (const id of ids) {
      const node = nodes.find((n) => n.id === id)
      if (node && node.isCustomPlaceName) {
        useProjectStore.getState().updateNodePlaceName(id, node.placeName, { isCustom: false })
      }
    }
    void runReverseGeocodeForNodes(ids)
    showToast(`已開始重新反查 ${ids.length} 個節點地名`)
  }

  const handleApplyTimestamp = (): void => {
    const iso = localDateTimeInputToIso(timeInput)
    if (!iso) return
    updateNodesBatch(
      selectedNodeIds,
      { timestamp: iso },
      `批次修改 ${selectedNodes.length} 個節點時間`
    )
    showToast(`已更新 ${selectedNodes.length} 個節點時間`)
  }

  const handleApplyDwell = (): void => {
    const val = Number(dwellInput)
    if (!Number.isFinite(val)) return
    updateNodesBatch(
      selectedNodeIds,
      { dwellDurationSec: val },
      `批次修改 ${selectedNodes.length} 個節點停留秒數`
    )
    showToast(`已更新 ${selectedNodes.length} 個節點停留秒數`)
  }

  const handleBatchRestoreLocation = (): void => {
    const restoredIds = resetNodesCoordinateBatch(selectedNodeIds)
    if (restoredIds.length === 0) {
      showToast('所選節點皆已是原始相片位置')
      return
    }
    if (isBatchMoving) {
      setMapPickMode(null)
    }
    const toGeocode = selectedNodes
      .filter((n) => restoredIds.includes(n.id) && !n.isCustomPlaceName)
      .map((n) => n.id)
    if (toGeocode.length > 0) {
      void runReverseGeocodeForNodes(toGeocode)
    }
    showToast(`已復原 ${restoredIds.length} 個節點為原始相片位置`)
  }

  return (
    <div className="rounded-xl border border-cyan-500/50 bg-slate-900/95 p-3 space-y-2.5 shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
          <Check className="w-3.5 h-3.5 text-cyan-400" />
          <span>已複選 {selectedNodes.length} 個節點</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => selectAllNodes(nodes.map((n) => n.id))}
            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 cursor-pointer"
          >
            全選
          </button>
          <button
            type="button"
            onClick={() => {
              if (isBatchMoving) setMapPickMode(null)
              clearMultiSelection()
            }}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
            title="取消複選"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Place Name */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10px] text-slate-400">批次修改地名</span>
          <button
            type="button"
            onClick={handleBatchReGeocode}
            className="inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300 cursor-pointer"
          >
            <RefreshCw className="w-2.5 h-2.5" />
            <span>重查地名</span>
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={placeInput}
            onChange={(e) => setPlaceInput(e.target.value)}
            placeholder="輸入共同顯示地名…"
            className="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="button"
            disabled={!placeInput.trim()}
            onClick={handleApplyPlaceName}
            className="px-2.5 py-1 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-semibold disabled:opacity-40 cursor-pointer shrink-0"
          >
            套用
          </button>
        </div>
      </div>

      {/* Timestamp */}
      <div>
        <span className="block text-[10px] text-slate-400 mb-1">批次修改時間</span>
        <div className="flex items-center gap-1.5">
          <input
            type="datetime-local"
            value={timeInput}
            onChange={(e) => setTimeInput(e.target.value)}
            className="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="button"
            disabled={!timeInput}
            onClick={handleApplyTimestamp}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] disabled:opacity-40 cursor-pointer shrink-0"
          >
            套用
          </button>
        </div>
      </div>

      {/* Dwell Duration */}
      <div>
        <span className="block text-[10px] text-slate-400 mb-1">批次停留秒數 (0.5–30s)</span>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={0.5}
            max={30}
            step={0.2}
            value={dwellInput}
            onChange={(e) => setDwellInput(e.target.value)}
            className="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="button"
            onClick={handleApplyDwell}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] cursor-pointer shrink-0"
          >
            套用
          </button>
        </div>
      </div>

      {/* Location & Visibility Actions */}
      <div className="grid grid-cols-2 gap-1.5 pt-1">
        <button
          type="button"
          onClick={() =>
            setMapPickMode(
              isBatchMoving ? null : { kind: 'move-nodes-batch', nodeIds: selectedNodeIds }
            )
          }
          className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-[11px] font-medium cursor-pointer ${
            isBatchMoving
              ? 'bg-cyan-500 text-slate-950'
              : 'bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700'
          }`}
        >
          <Crosshair className="w-3 h-3" />
          <span>{isBatchMoving ? '選取位置中…' : '編輯位置'}</span>
        </button>

        <button
          type="button"
          disabled={!hasRestorableNode}
          onClick={handleBatchRestoreLocation}
          className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>復原地點</span>
        </button>
      </div>

      {hasAnyPhotoCluster && (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              updateNodesBatch(
                selectedNodeIds,
                { photosHidden: false },
                `批次顯示 ${selectedNodes.length} 個節點相片`
              )
              showToast('已顯示所選節點的所有相片')
            }}
            className="inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md text-[11px] bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
          >
            <Eye className="w-3 h-3" />
            <span>全部顯示</span>
          </button>
          <button
            type="button"
            onClick={() => {
              updateNodesBatch(
                selectedNodeIds,
                { photosHidden: true },
                `批次隱藏 ${selectedNodes.length} 個節點相片`
              )
              showToast('已隱藏所選節點的所有相片')
            }}
            className="inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md text-[11px] bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
          >
            <EyeOff className="w-3 h-3" />
            <span>全部隱藏</span>
          </button>
        </div>
      )}

      <div className="pt-1.5 border-t border-slate-800 flex justify-end">
        <button
          type="button"
          onClick={() => {
            const count = selectedNodes.length
            deleteNodesBatch(selectedNodeIds)
            clearMultiSelection()
            showToast(`已刪除 ${count} 個節點`)
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] text-red-300 hover:bg-red-500/15 border border-red-500/30 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
          <span>刪除所選節點</span>
        </button>
      </div>
    </div>
  )
}

export const BatchSegmentsPanel: React.FC = () => {
  const segments = useProjectStore((s) => s.project.segments)
  const updateSegmentsBatch = useProjectStore((s) => s.updateSegmentsBatch)

  const selectedSegmentIds = useUiStore((s) => s.selectedSegmentIds)
  const selectAllSegments = useUiStore((s) => s.selectAllSegments)
  const clearMultiSelection = useUiStore((s) => s.clearMultiSelection)
  const showToast = useUiStore((s) => s.showToast)

  const selectedSegments = segments.filter((s) => selectedSegmentIds.includes(s.id))
  if (selectedSegments.length < 2) return null

  const firstMode = selectedSegments[0].transportMode
  const sharedMode = selectedSegments.every((s) => s.transportMode === firstMode)
    ? firstMode
    : null
  const avgDuration = Number(
    (
      selectedSegments.reduce((sum, s) => sum + s.durationSec, 0) / selectedSegments.length
    ).toFixed(1)
  )
  const avgSpeed = Number(
    (
      selectedSegments.reduce((sum, s) => sum + s.speedMultiplier, 0) / selectedSegments.length
    ).toFixed(2)
  )

  return (
    <div className="rounded-xl border border-cyan-500/50 bg-slate-900/95 p-3 space-y-2.5 shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
          <Check className="w-3.5 h-3.5 text-cyan-400" />
          <span>已複選 {selectedSegments.length} 個移動方式</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => selectAllSegments(segments.map((s) => s.id))}
            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 cursor-pointer"
          >
            全選
          </button>
          <button
            type="button"
            onClick={() => clearMultiSelection()}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
            title="取消複選"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Transport Mode Picker */}
      <div>
        <div className="text-[10px] text-slate-400 mb-1.5">批次設定交通工具</div>
        <div className="grid grid-cols-4 gap-1">
          {TRANSPORT_MODE_LIST.map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                updateSegmentsBatch(selectedSegmentIds, { transportMode: mode.id })
                showToast(`已將 ${selectedSegments.length} 個區段設為「${mode.label}」`)
              }}
              className={`flex flex-col items-center gap-0.5 py-1.5 px-1 rounded border text-[10px] transition-colors cursor-pointer ${
                sharedMode === mode.id
                  ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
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
          <span>批次基礎移動秒數</span>
          <span className="font-mono text-slate-200">{avgDuration.toFixed(1)}s</span>
        </div>
        <input
          type="range"
          min={0.5}
          max={10}
          step={0.1}
          value={avgDuration}
          onChange={(e) =>
            updateSegmentsBatch(
              selectedSegmentIds,
              { durationSec: Number(e.target.value) },
              'batch-seg-duration'
            )
          }
          className="w-full accent-cyan-400 cursor-pointer"
        />
      </div>

      {/* Speed Multiplier */}
      <div>
        <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
          <span>批次區段速度倍率</span>
          <span className="font-mono text-cyan-300">{avgSpeed.toFixed(2)}x</span>
        </div>
        <div className="flex items-center gap-1 mb-1.5">
          {SPEED_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() =>
                updateSegmentsBatch(selectedSegmentIds, { speedMultiplier: preset })
              }
              className={`flex-1 py-0.5 rounded text-[10px] font-mono border cursor-pointer ${
                Math.abs(avgSpeed - preset) < 0.02
                  ? 'border-cyan-500/70 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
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
          value={avgSpeed}
          onChange={(e) =>
            updateSegmentsBatch(
              selectedSegmentIds,
              { speedMultiplier: Number(e.target.value) },
              'batch-seg-speed'
            )
          }
          className="w-full accent-cyan-400 cursor-pointer"
        />
      </div>
    </div>
  )
}
