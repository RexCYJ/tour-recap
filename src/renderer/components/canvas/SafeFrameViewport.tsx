import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Crosshair, Loader2, Search, X } from 'lucide-react'
import { RESOLUTION_MATRIX, computeSafeFrameSize, getAspectKey } from '@shared/constants/resolutions'
import { buildTimelineSchedule, evaluateTimelineState } from '@shared/engine'
import type { GeocodeSearchItem } from '@shared/types/ipc'
import { useTimelinePlayback } from '@renderer/hooks/useTimelinePlayback'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'
import { THEME_CONFIGS } from '@themes/themeConfigs'
import { HudOverlay } from './HudOverlay'
import { MapAttributionOverlay } from './MapAttributionOverlay'
import { MapCanvas } from './MapCanvas'
import { PhotoCardOverlay } from './PhotoCardOverlay'
import { ThemeAtmosphereOverlay } from './ThemeAtmosphereOverlay'

export const SafeFrameViewport: React.FC = () => {
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const [containerSize, setContainerSize] = useState({ width: 960, height: 640 })

  const project = useProjectStore((s) => s.project)
  const aspectRatio = project.canvas.aspectRatio
  const orientation = project.canvas.orientation
  const photos = project.photos
  const nodes = project.nodes
  const addWaypoint = useProjectStore((s) => s.addWaypoint)

  const mapPickMode = useUiStore((s) => s.mapPickMode)
  const setMapPickMode = useUiStore((s) => s.setMapPickMode)
  const currentTimeSec = useUiStore((s) => s.currentTimeSec)
  const cameraControlMode = useUiStore((s) => s.cameraControlMode)
  const selectedNodeId = useUiStore((s) => s.selectedNodeId)
  const setSelectedNodeId = useUiStore((s) => s.setSelectedNodeId)
  const setExpandedNodeId = useUiStore((s) => s.setExpandedNodeId)
  const setSidebarTab = useUiStore((s) => s.setSidebarTab)
  const requestMapFocus = useUiStore((s) => s.requestMapFocus)
  const showToast = useUiStore((s) => s.showToast)

  const [waypointQuery, setWaypointQuery] = useState('')
  const [waypointResults, setWaypointResults] = useState<GeocodeSearchItem[]>([])
  const [searchingWaypoint, setSearchingWaypoint] = useState(false)

  const aspectKey = getAspectKey(aspectRatio, orientation)
  const exportSpec = RESOLUTION_MATRIX['1080p'][aspectKey]

  useEffect(() => {
    const el = wrapperRef.current
    if (!el) return

    const update = (): void => {
      const rect = el.getBoundingClientRect()
      setContainerSize({ width: rect.width, height: rect.height })
    }

    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!mapPickMode) {
      setWaypointQuery('')
      setWaypointResults([])
      return
    }

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setMapPickMode(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mapPickMode, setMapPickMode])

  const handleWaypointSearch = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const q = waypointQuery.trim()
    if (!q) return
    setSearchingWaypoint(true)
    try {
      const results = await window.tourRecapAPI.geocode.search(q)
      setWaypointResults(results)
      if (results.length === 0) {
        showToast('找不到符合的地點名稱')
      }
    } catch {
      showToast('地點搜尋失敗，請稍後再試')
    } finally {
      setSearchingWaypoint(false)
    }
  }

  const handlePickSearchedWaypoint = (item: GeocodeSearchItem): void => {
    const anchorNode =
      nodes.find((n) => n.id === selectedNodeId) ?? nodes[nodes.length - 1]
    const baseMs = anchorNode ? Date.parse(anchorNode.timestamp) : Date.now()
    const nextIso = new Date(
      (Number.isFinite(baseMs) ? baseMs : Date.now()) + 30 * 60_000
    ).toISOString()

    const newNodeId = addWaypoint({
      coordinate: { lat: item.lat, lng: item.lng },
      timestamp: nextIso,
      placeName: item.placeName,
      isCustomPlaceName: false,
      country: item.country,
      city: item.city
    })

    setMapPickMode(null)
    setSidebarTab('timeline')
    setSelectedNodeId(newNodeId)
    setExpandedNodeId(newNodeId)
    requestMapFocus(item.lng, item.lat, 12)
    showToast(`已新增途經點「${item.placeName}」`)
  }

  let pickBannerLabel = ''
  if (mapPickMode?.kind === 'assign-photo') {
    const fileName = photos[mapPickMode.photoId]?.fileName ?? '相片'
    pickBannerLabel = `請在地圖上點選「${fileName}」的拍攝位置`
  } else if (mapPickMode?.kind === 'assign-photos-batch') {
    pickBannerLabel = `請在地圖上點選已選取的 ${mapPickMode.photoIds.length} 張相片的共同位置`
  } else if (mapPickMode?.kind === 'move-node') {
    const placeName = nodes.find((n) => n.id === mapPickMode.nodeId)?.placeName ?? '節點'
    pickBannerLabel = `請拖曳「${placeName}」圖釘，或點擊地圖設定新位置`
  } else if (mapPickMode?.kind === 'move-nodes-batch') {
    pickBannerLabel = `請在地圖上點選已選取的 ${mapPickMode.nodeIds.length} 個節點的新位置`
  } else if (mapPickMode?.kind === 'add-waypoint') {
    pickBannerLabel = '請在地圖上點選途經點位置，或直接搜尋地名新增'
  }

  const frameSize = computeSafeFrameSize(containerSize.width, containerSize.height, aspectKey, 36)
  const orientationLabel = aspectRatio === '1:1' ? '方形' : orientation === 'landscape' ? '橫式' : '直式'

  const schedule = useMemo(() => buildTimelineSchedule(project), [project])
  useTimelinePlayback(schedule.totalDurationSec)

  const frameState = useMemo(() => {
    if (
      cameraControlMode !== 'timeline' ||
      project.nodes.length === 0 ||
      frameSize.width <= 0 ||
      frameSize.height <= 0
    ) {
      return null
    }
    return evaluateTimelineState(project, currentTimeSec, frameSize)
  }, [cameraControlMode, project, currentTimeSec, frameSize])

  return (
    <div
      ref={wrapperRef}
      className="relative flex-1 min-h-0 w-full bg-[#060911] flex items-center justify-center overflow-hidden"
    >
      {/* Subtle studio grid backdrop outside the safe frame */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.3) 1px, transparent 0)',
          backgroundSize: '20px 20px'
        }}
      />

      {/* Non-exporting map pick mode instruction banner */}
      {mapPickMode && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 w-full max-w-md px-3">
          <div className="rounded-xl border border-cyan-400/70 bg-slate-900/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-cyan-200 font-medium min-w-0">
                <Crosshair className="w-4 h-4 text-cyan-400 shrink-0" />
                <span className="truncate">{pickBannerLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => setMapPickMode(null)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 shrink-0 cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>取消</span>
              </button>
            </div>

            {mapPickMode.kind === 'add-waypoint' && (
              <div className="mt-2">
                <form onSubmit={handleWaypointSearch} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={waypointQuery}
                    onChange={(e) => setWaypointQuery(e.target.value)}
                    placeholder="搜尋地點（如：東京車站、淺草寺…）"
                    className="flex-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    type="submit"
                    disabled={searchingWaypoint || !waypointQuery.trim()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {searchingWaypoint ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Search className="w-3 h-3" />
                    )}
                    <span>搜尋</span>
                  </button>
                </form>

                {waypointResults.length > 0 && (
                  <div className="mt-1.5 max-h-36 overflow-y-auto rounded-md border border-slate-800 bg-slate-950 divide-y divide-slate-800/80">
                    {waypointResults.map((item, idx) => (
                      <button
                        key={`${item.lat}-${item.lng}-${idx}`}
                        type="button"
                        onClick={() => handlePickSearchedWaypoint(item)}
                        className="w-full px-2.5 py-1.5 text-left hover:bg-slate-800/80 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-medium text-slate-100">{item.placeName}</div>
                        <div className="text-[10px] text-slate-400 truncate">{item.displayName}</div>
                      </button>
                    ))}
                    <div className="px-2.5 py-1 text-[10px] text-slate-500 bg-slate-950/90">
                      資料來源：© OpenStreetMap contributors (Nominatim)
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {frameSize.width > 0 && frameSize.height > 0 && (
        <div className="relative flex flex-col items-center">
          {/* Top metadata label outside safe crop frame */}
          <div className="w-full flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1.5 px-0.5 select-none">
            <span>
              安全裁切框 · {aspectKey} ({orientationLabel})
            </span>
            <span className="text-slate-500">基準輸出 {exportSpec.label}</span>
          </div>

          {/* WYSIWYG Safe Crop Frame */}
          <div
            style={{
              width: `${frameSize.width}px`,
              height: `${frameSize.height}px`,
              backgroundColor: THEME_CONFIGS[project.canvas.theme].mapPalette.background
            }}
            className="relative overflow-hidden rounded-[2px] ring-1 ring-slate-600/80 shadow-[0_0_0_9999px_rgba(3,5,10,0.68),0_20px_50px_rgba(0,0,0,0.75)]"
          >
            <MapCanvas frameState={frameState} />
            <ThemeAtmosphereOverlay theme={project.canvas.theme} />
            <PhotoCardOverlay
              frameState={frameState}
              frameWidth={frameSize.width}
              frameHeight={frameSize.height}
            />
            <HudOverlay
              frameState={frameState}
              frameWidth={frameSize.width}
              frameHeight={frameSize.height}
            />
            <MapAttributionOverlay
              frameState={frameState}
              frameWidth={frameSize.width}
              frameHeight={frameSize.height}
            />

            {/* Subtle safe-frame corner markers (non-exporting editor chrome) */}
            <span className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-cyan-400/70" />
            <span className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-cyan-400/70" />
            <span className="pointer-events-none absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-cyan-400/70" />
            <span className="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-cyan-400/70" />
          </div>
        </div>
      )}
    </div>
  )
}
