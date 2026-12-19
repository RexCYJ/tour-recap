import React, { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  Play,
  RefreshCw,
  RotateCcw,
  Scissors,
  Trash2
} from 'lucide-react'
import { getNodeStartTimeSec } from '@shared/engine'
import type { PhotoItem, TimelineNode } from '@shared/types/project'
import { formatCoordinate, haversineMeters } from '@shared/utils/geo'
import { getMediaUrl } from '@shared/utils/mediaUrl'
import { computeEffectiveDwellSec } from '@shared/utils/timelineDuration'
import {
  getOriginalNodeCoordinate,
  isoToLocalDateTimeInput,
  localDateTimeInputToIso
} from '@shared/utils/timelineOps'
import { runReverseGeocodeForNodes } from '@renderer/services/photoWorkflow'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

interface TimelineNodeCardProps {
  node: TimelineNode
  index: number
  photos: Record<string, PhotoItem>
}

function formatDisplayTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export const TimelineNodeCard: React.FC<TimelineNodeCardProps> = ({ node, index, photos }) => {
  const selectedNodeIds = useUiStore((s) => s.selectedNodeIds)
  const expandedNodeId = useUiStore((s) => s.expandedNodeId)
  const isGeocoding = useUiStore((s) => Boolean(s.geocodingNodeIds[node.id]))
  const mapPickMode = useUiStore((s) => s.mapPickMode)

  const selectSingleNode = useUiStore((s) => s.selectSingleNode)
  const toggleNodeSelection = useUiStore((s) => s.toggleNodeSelection)
  const setSelectedNodeId = useUiStore((s) => s.setSelectedNodeId)
  const setExpandedNodeId = useUiStore((s) => s.setExpandedNodeId)
  const setMapPickMode = useUiStore((s) => s.setMapPickMode)
  const setRelinkModalOpen = useUiStore((s) => s.setRelinkModalOpen)
  const requestMapFocus = useUiStore((s) => s.requestMapFocus)
  const seekToTime = useUiStore((s) => s.seekToTime)
  const showToast = useUiStore((s) => s.showToast)

  const updateNodePlaceName = useProjectStore((s) => s.updateNodePlaceName)
  const updateNodeTimestamp = useProjectStore((s) => s.updateNodeTimestamp)
  const updateNodeCoordinate = useProjectStore((s) => s.updateNodeCoordinate)
  const resetNodeCoordinateToOriginal = useProjectStore((s) => s.resetNodeCoordinateToOriginal)
  const updateNodeDwellDuration = useProjectStore((s) => s.updateNodeDwellDuration)
  const reorderPhotoInNode = useProjectStore((s) => s.reorderPhotoInNode)
  const extractPhotoFromNode = useProjectStore((s) => s.extractPhotoFromNode)
  const togglePhotoHidden = useProjectStore((s) => s.togglePhotoHidden)
  const updatePhotoTimestamp = useProjectStore((s) => s.updatePhotoTimestamp)
  const deletePhoto = useProjectStore((s) => s.deletePhoto)
  const deleteNode = useProjectStore((s) => s.deleteNode)
  const globalSpeed = useProjectStore((s) => s.project.canvas.globalSpeedMultiplier)
  const effectiveDwellSec = computeEffectiveDwellSec(node, globalSpeed)
  const isCustomSpeed = Math.abs(globalSpeed - 1.0) >= 0.05

  const isSelected = selectedNodeIds.includes(node.id)
  const isMultiBadge = selectedNodeIds.length >= 2 && isSelected
  const isExpanded = expandedNodeId === node.id
  const isMovePicking = mapPickMode?.kind === 'move-node' && mapPickMode.nodeId === node.id

  const [placeInput, setPlaceInput] = useState(node.placeName)
  const [latInput, setLatInput] = useState(node.coordinate.lat.toFixed(5))
  const [lngInput, setLngInput] = useState(node.coordinate.lng.toFixed(5))

  useEffect(() => {
    setPlaceInput(node.placeName)
  }, [node.placeName])

  useEffect(() => {
    setLatInput(node.coordinate.lat.toFixed(5))
    setLngInput(node.coordinate.lng.toFixed(5))
  }, [node.coordinate.lat, node.coordinate.lng])

  const nodePhotos = node.photoIds
    .map((id) => photos[id])
    .filter((p): p is PhotoItem => Boolean(p))
  const coverPhoto = nodePhotos.find((p) => !p.hidden) ?? nodePhotos[0]
  const hasMtimeWarning = nodePhotos.some((p) => p.timeSource === 'mtime')
  const hasMissingPhoto = nodePhotos.some((p) => p.missing)
  const visibleCount = nodePhotos.filter((p) => !p.hidden).length
  const originalCoordinate = getOriginalNodeCoordinate(node, photos)
  const isCoordinateModified =
    originalCoordinate !== null && haversineMeters(node.coordinate, originalCoordinate) >= 0.5

  const handleSelectOrToggle = (e: React.MouseEvent): void => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      toggleNodeSelection(node.id)
      return
    }
    selectSingleNode(node.id)
    requestMapFocus(node.coordinate.lng, node.coordinate.lat, 12)
  }

  const handleToggleExpand = (e: React.MouseEvent): void => {
    e.stopPropagation()
    selectSingleNode(node.id)
    setExpandedNodeId(isExpanded ? null : node.id)
  }

  const commitPlaceName = (): void => {
    const trimmed = placeInput.trim()
    if (trimmed && trimmed !== node.placeName) {
      updateNodePlaceName(node.id, trimmed, { isCustom: true })
    } else {
      setPlaceInput(node.placeName)
    }
  }

  const commitCoordinates = (): void => {
    const lat = Number(latInput)
    const lng = Number(lngInput)
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      updateNodeCoordinate(node.id, { lat, lng })
    } else {
      setLatInput(node.coordinate.lat.toFixed(5))
      setLngInput(node.coordinate.lng.toFixed(5))
    }
  }

  const handleReGeocode = (): void => {
    updateNodePlaceName(node.id, node.placeName, { isCustom: false })
    void runReverseGeocodeForNodes([node.id])
  }

  const handleRestoreOriginalLocation = (): void => {
    const restored = resetNodeCoordinateToOriginal(node.id)
    if (!restored) return
    if (isMovePicking) {
      setMapPickMode(null)
    }
    requestMapFocus(restored.lng, restored.lat, 12)
    showToast('已復原為原始相片位置')
    if (!node.isCustomPlaceName) {
      void runReverseGeocodeForNodes([node.id])
    }
  }

  return (
    <div
      className={`rounded-xl border transition-colors ${
        isSelected
          ? 'border-cyan-500/70 bg-slate-900/95 shadow-[0_0_0_1px_rgba(34,211,238,0.2)]'
          : 'border-slate-800/90 bg-slate-900/60 hover:border-slate-700'
      }`}
    >
      {/* Summary Row */}
      <div
        onClick={handleSelectOrToggle}
        className="p-2.5 flex items-start gap-2.5 cursor-pointer"
      >
        <div className="relative shrink-0">
          {coverPhoto ? (
            <img
              src={getMediaUrl(coverPhoto.thumbKey)}
              alt={coverPhoto.fileName}
              className="w-12 h-12 rounded-lg object-cover border border-slate-700/80 bg-slate-950"
              loading="lazy"
            />
          ) : (
            <div className="w-12 h-12 rounded-lg border border-amber-500/40 bg-amber-500/10 flex items-center justify-center">
              <MapPin className="w-5 h-5 text-amber-400" />
            </div>
          )}
          <span
            className={`absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center border border-slate-950 ${
              node.type === 'waypoint'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-cyan-400 text-slate-950'
            }`}
          >
            {index + 1}
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-100 truncate">{node.placeName}</span>
            {isGeocoding && <Loader2 className="w-3 h-3 animate-spin text-cyan-400 shrink-0" />}
            {hasMissingPhoto && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setRelinkModalOpen(true)
                }}
                title="此節點含遺失原圖，點擊開啟路徑修復"
                className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-red-500/20 border border-red-500/50 text-[10px] text-red-300 hover:bg-red-500/30 shrink-0 cursor-pointer"
              >
                <AlertTriangle className="w-2.5 h-2.5" />
                <span>斷鏈</span>
              </button>
            )}
            {hasMtimeWarning && (
              <span
                title="部分相片缺少 EXIF 拍攝時間，已暫時退回檔案修改時間"
                className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] text-amber-300 shrink-0"
              >
                <AlertTriangle className="w-2.5 h-2.5" />
                <span>缺時間</span>
              </span>
            )}
          </div>

          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
            {formatDisplayTime(node.timestamp)}
          </div>

          <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500 font-mono">
            <span className="truncate">{formatCoordinate(node.coordinate)}</span>
            <span className="px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 shrink-0">
              {node.type === 'waypoint' ? '途經點' : `${visibleCount}/${nodePhotos.length} 張`} ·{' '}
              <span className={isCustomSpeed ? 'text-cyan-300' : undefined}>
                {effectiveDwellSec.toFixed(1)}s
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isMultiBadge && (
            <span className="w-4 h-4 rounded-full bg-cyan-500 text-slate-950 flex items-center justify-center">
              <Check className="w-2.5 h-2.5 stroke-[3]" />
            </span>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              const project = useProjectStore.getState().project
              const startSec = getNodeStartTimeSec(project, node.id)
              if (startSec !== null) {
                seekToTime(startSec + Math.min(0.35, node.dwellDurationSec * 0.25), { pause: true })
              }
            }}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300 shrink-0 cursor-pointer"
            title="預覽此節點鏡頭與相片"
            aria-label="預覽此節點鏡頭與相片"
          >
            <Play className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleExpand}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 shrink-0 cursor-pointer"
            title={isExpanded ? '收合編輯' : '展開編輯'}
            aria-label={isExpanded ? '收合編輯' : '展開編輯'}
          >
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Expanded Editor */}
      {isExpanded && (
        <div className="border-t border-slate-800/80 p-3 space-y-3 bg-slate-950/50 rounded-b-xl">
          {/* Place Name */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-slate-400">顯示地名</label>
              <button
                type="button"
                onClick={handleReGeocode}
                disabled={isGeocoding}
                className="inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-2.5 h-2.5 ${isGeocoding ? 'animate-spin' : ''}`} />
                <span>重查地名</span>
              </button>
            </div>
            <input
              type="text"
              value={placeInput}
              onChange={(e) => setPlaceInput(e.target.value)}
              onBlur={commitPlaceName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitPlaceName()
                  ;(e.target as HTMLInputElement).blur()
                }
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          {/* Timestamp & Dwell Duration */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">節點時間</label>
              <input
                type="datetime-local"
                value={isoToLocalDateTimeInput(node.timestamp)}
                onChange={(e) => {
                  const iso = localDateTimeInputToIso(e.target.value)
                  if (iso) updateNodeTimestamp(node.id, iso)
                }}
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                停留秒數 ({node.dwellDurationSec.toFixed(1)}s)
              </label>
              <input
                type="number"
                min={0.5}
                max={30}
                step={0.2}
                value={node.dwellDurationSec}
                onChange={(e) => updateNodeDwellDuration(node.id, Number(e.target.value) || 2.0)}
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {/* Coordinates + Edit / Restore Location */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[11px] text-slate-400">經緯度</span>
              <div className="flex items-center gap-1.5">
                {originalCoordinate !== null && (
                  <button
                    type="button"
                    disabled={!isCoordinateModified}
                    onClick={handleRestoreOriginalLocation}
                    title={
                      isCoordinateModified
                        ? '重設為原始相片位置資訊'
                        : '目前已為原始相片位置'
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>復原地點</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (isMovePicking) {
                      setMapPickMode(null)
                    } else {
                      setSelectedNodeId(node.id)
                      setMapPickMode({ kind: 'move-node', nodeId: node.id })
                      requestMapFocus(node.coordinate.lng, node.coordinate.lat, 12)
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                    isMovePicking
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-800 text-cyan-300 hover:bg-slate-700'
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                  <span>{isMovePicking ? '編輯位置中…' : '編輯位置'}</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.0001"
                value={latInput}
                onChange={(e) => setLatInput(e.target.value)}
                onBlur={commitCoordinates}
                aria-label="緯度"
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
              />
              <input
                type="number"
                step="0.0001"
                value={lngInput}
                onChange={(e) => setLngInput(e.target.value)}
                onBlur={commitCoordinates}
                aria-label="經度"
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {/* Cluster Photos List */}
          {node.type === 'photo-cluster' && nodePhotos.length > 0 && (
            <div>
              <div className="text-[11px] text-slate-400 mb-1.5">
                節點內相片 ({nodePhotos.length})
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                {nodePhotos.map((photo, pIdx) => (
                  <div
                    key={photo.id}
                    className={`rounded-lg border p-1.5 flex flex-col gap-1.5 ${
                      photo.hidden
                        ? 'border-slate-800/60 bg-slate-900/30 opacity-60'
                        : 'border-slate-800 bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <img
                        src={getMediaUrl(photo.thumbKey)}
                        alt={photo.fileName}
                        className="w-9 h-9 rounded object-cover shrink-0 bg-slate-950"
                        loading="lazy"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-[11px] text-slate-200 truncate">{photo.fileName}</div>
                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400">
                          <span>{formatDisplayTime(photo.capturedAt)}</span>
                          {photo.missing && (
                            <button
                              type="button"
                              onClick={() => setRelinkModalOpen(true)}
                              className="text-red-300 hover:underline cursor-pointer"
                            >
                              · 原圖遺失
                            </button>
                          )}
                          {photo.timeSource === 'mtime' && (
                            <span className="text-amber-400">· 檔案時間</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {nodePhotos.length > 1 && (
                          <>
                            <button
                              type="button"
                              disabled={pIdx === 0}
                              onClick={() => reorderPhotoInNode(node.id, pIdx, pIdx - 1)}
                              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 disabled:opacity-30 cursor-pointer"
                              title="上移順序"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={pIdx === nodePhotos.length - 1}
                              onClick={() => reorderPhotoInNode(node.id, pIdx, pIdx + 1)}
                              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 disabled:opacity-30 cursor-pointer"
                              title="下移順序"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const newId = extractPhotoFromNode(node.id, photo.id)
                                if (newId) {
                                  setSelectedNodeId(newId)
                                  setExpandedNodeId(newId)
                                  showToast(`已將「${photo.fileName}」拆分為獨立節點`)
                                }
                              }}
                              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300 cursor-pointer"
                              title="拆分為獨立節點"
                            >
                              <Scissors className="w-3 h-3" />
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => togglePhotoHidden(photo.id)}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 cursor-pointer"
                          title={photo.hidden ? '在影片中顯示' : '在影片中隱藏'}
                        >
                          {photo.hidden ? (
                            <EyeOff className="w-3 h-3 text-slate-500" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => deletePhoto(photo.id)}
                          className="p-1 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-300 cursor-pointer"
                          title="移除此相片"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {photo.timeSource === 'mtime' && (
                      <div className="flex items-center gap-1.5 pl-11">
                        <span className="text-[10px] text-amber-300 shrink-0">更正時間:</span>
                        <input
                          type="datetime-local"
                          value={isoToLocalDateTimeInput(photo.capturedAt)}
                          onChange={(e) => {
                            const iso = localDateTimeInputToIso(e.target.value)
                            if (iso) updatePhotoTimestamp(photo.id, iso)
                          }}
                          className="flex-1 rounded border border-amber-500/40 bg-slate-950 px-1.5 py-0.5 text-[10px] font-mono text-slate-100 focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Delete Node */}
          <div className="pt-2 border-t border-slate-800/80 flex justify-end">
            <button
              type="button"
              onClick={() => {
                deleteNode(node.id)
                if (isSelected) setSelectedNodeId(null)
                if (expandedNodeId === node.id) setExpandedNodeId(null)
                showToast(`已刪除節點「${node.placeName}」`)
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] text-red-300 hover:bg-red-500/15 border border-red-500/30 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>{node.type === 'waypoint' ? '刪除途經點' : '刪除節點與相片'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
