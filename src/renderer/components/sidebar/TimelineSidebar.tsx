import React, { useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Compass,
  Gauge,
  Layers,
  MapPin,
  MapPinPlus,
  Maximize2,
  Pause,
  Play
} from 'lucide-react'
import { buildTimelineSchedule } from '@shared/engine'
import { runReverseGeocodeForNodes } from '@renderer/services/photoWorkflow'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'
import { BatchNodesPanel, BatchSegmentsPanel } from './BatchEditPanel'
import { PendingPhotosTab } from './PendingPhotosTab'
import { SegmentConnector } from './SegmentConnector'
import { TimelineNodeCard } from './TimelineNodeCard'

export const TimelineSidebar: React.FC = () => {
  const project = useProjectStore((s) => s.project)
  const reclusterTimeline = useProjectStore((s) => s.reclusterTimeline)
  const loadDemoItinerary = useProjectStore((s) => s.loadDemoItinerary)
  const setGlobalSpeedMultiplier = useProjectStore((s) => s.setGlobalSpeedMultiplier)
  const bakeGlobalSpeedToTimeline = useProjectStore((s) => s.bakeGlobalSpeedToTimeline)

  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed)
  const sidebarTab = useUiStore((s) => s.sidebarTab)
  const setSidebarTab = useUiStore((s) => s.setSidebarTab)
  const selectedNodeIds = useUiStore((s) => s.selectedNodeIds)
  const selectedSegmentIds = useUiStore((s) => s.selectedSegmentIds)
  const telemetry = useUiStore((s) => s.cameraTelemetry)
  const isPlaying = useUiStore((s) => s.isPlaying)
  const setIsPlaying = useUiStore((s) => s.setIsPlaying)
  const currentTimeSec = useUiStore((s) => s.currentTimeSec)
  const setCurrentTimeSec = useUiStore((s) => s.setCurrentTimeSec)
  const mapPickMode = useUiStore((s) => s.mapPickMode)
  const setMapPickMode = useUiStore((s) => s.setMapPickMode)
  const requestMapFitBounds = useUiStore((s) => s.requestMapFitBounds)
  const showToast = useUiStore((s) => s.showToast)

  const [telemetryOpen, setTelemetryOpen] = useState(false)
  const [speedScalerOpen, setSpeedScalerOpen] = useState(false)
  const [includeDwell, setIncludeDwell] = useState(true)

  if (sidebarCollapsed) {
    return null
  }

  const pendingPhotos = Object.values(project.photos)
    .filter((p) => p.gps === null)
    .sort((a, b) => (Date.parse(a.capturedAt) || 0) - (Date.parse(b.capturedAt) || 0))

  const segmentByPair = new Map(
    project.segments.map((seg) => [`${seg.fromNodeId}->${seg.toNodeId}`, seg])
  )

  const isAddingWaypoint = mapPickMode?.kind === 'add-waypoint'
  const globalSpeed = Math.max(0.5, Math.min(2.0, project.canvas.globalSpeedMultiplier))
  const isCustomSpeed = Math.abs(globalSpeed - 1.0) >= 0.05
  const currentTotalSec = buildTimelineSchedule(project).totalDurationSec
  const baseTotalSec =
    project.nodes.length === 0
      ? 0
      : buildTimelineSchedule({
          ...project,
          canvas: { ...project.canvas, globalSpeedMultiplier: 1.0 }
        }).totalDurationSec

  const handleGlobalSpeedChange = (nextSpeedRaw: number): void => {
    const nextSpeed = Number(Math.max(0.5, Math.min(2.0, nextSpeedRaw)).toFixed(1))
    if (Math.abs(nextSpeed - globalSpeed) < 1e-4) return
    const ratio = currentTotalSec > 0 ? currentTimeSec / currentTotalSec : 0
    setGlobalSpeedMultiplier(nextSpeed, 'global-speed')
    const updatedProject = useProjectStore.getState().project
    const nextTotal = buildTimelineSchedule(updatedProject).totalDurationSec
    if (nextTotal > 0) {
      setCurrentTimeSec(ratio * nextTotal)
    }
  }

  const handlePreviewToggle = (): void => {
    if (project.nodes.length === 0 || currentTotalSec <= 0) return
    if (isPlaying) {
      setIsPlaying(false)
      return
    }
    if (currentTimeSec >= currentTotalSec - 0.01) {
      setCurrentTimeSec(0)
    }
    setIsPlaying(true)
  }

  return (
    <aside className="w-[356px] shrink-0 border-l border-slate-800/90 bg-slate-950/95 flex flex-col min-h-0 select-none">
      {/* Sidebar Tabs */}
      <div className="h-11 shrink-0 border-b border-slate-800/80 px-2 flex items-center gap-1">
        <button
          type="button"
          onClick={() => setSidebarTab('timeline')}
          className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
            sidebarTab === 'timeline'
              ? 'bg-slate-800 text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          時間軸 ({project.nodes.length})
        </button>
        <button
          type="button"
          onClick={() => setSidebarTab('pending')}
          className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            sidebarTab === 'pending'
              ? 'bg-slate-800 text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>待定位 ({pendingPhotos.length})</span>
          {pendingPhotos.length > 0 && (
            <span className="w-2 h-2 rounded-full bg-amber-400" />
          )}
        </button>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-2.5">
        {sidebarTab === 'timeline' ? (
          <>
            {/* Quick Timeline Actions */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMapPickMode(isAddingWaypoint ? null : { kind: 'add-waypoint' })}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  isAddingWaypoint
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                    : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-slate-800'
                }`}
              >
                <MapPinPlus className="w-3.5 h-3.5" />
                <span>{isAddingWaypoint ? '取消新增途經點' : '新增途經點'}</span>
              </button>

              {project.nodes.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const needGeocodeIds = reclusterTimeline()
                      const nextProject = useProjectStore.getState().project
                      const validNodeIds = new Set(nextProject.nodes.map((n) => n.id))
                      const validSegmentIds = new Set(nextProject.segments.map((s) => s.id))
                      const validPendingIds = new Set(
                        Object.values(nextProject.photos)
                          .filter((p) => p.gps === null)
                          .map((p) => p.id)
                      )
                      useUiStore
                        .getState()
                        .pruneSelections(validNodeIds, validSegmentIds, validPendingIds)
                      if (needGeocodeIds.length > 0) {
                        void runReverseGeocodeForNodes(needGeocodeIds)
                      }
                      showToast(
                        `已依 ${project.map.clusteringRadiusMeters}m / ${project.map.clusteringMaxGapMinutes}分 重新分組`
                      )
                    }}
                    title={`依設定 (${project.map.clusteringRadiusMeters}m / ${project.map.clusteringMaxGapMinutes}分) 重新分組相片`}
                    className="inline-flex items-center gap-1 py-1.5 px-2.5 rounded-lg text-xs bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition-colors cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>重組</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSpeedScalerOpen((v) => !v)}
                    title="整體速度與倍速預覽（與底部倍速同步）"
                    aria-label="整體速度與倍速預覽"
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[10px] font-mono transition-colors cursor-pointer ${
                      speedScalerOpen || isCustomSpeed
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
                    }`}
                  >
                    <Gauge className="w-3.5 h-3.5" />
                    {isCustomSpeed && <span>{globalSpeed.toFixed(1)}x</span>}
                  </button>

                  <button
                    type="button"
                    onClick={() => requestMapFitBounds()}
                    title="全景顯示所有路線節點"
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition-colors cursor-pointer"
                    aria-label="全景顯示所有節點"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>

            {speedScalerOpen && project.nodes.length > 0 && (
              <div className="rounded-xl border border-cyan-500/35 bg-slate-900/90 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-cyan-200">
                    整體速度即時預覽
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    1.0x {baseTotalSec.toFixed(1)}s →{' '}
                    <span className="text-cyan-300">{currentTotalSec.toFixed(1)}s</span>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePreviewToggle}
                    title={isPlaying ? '暫停預覽' : '立即播放預覽此倍速'}
                    aria-label={isPlaying ? '暫停預覽' : '播放預覽'}
                    className="h-6 w-6 shrink-0 rounded-full bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 flex items-center justify-center text-cyan-200 cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="w-3 h-3" />
                    ) : (
                      <Play className="w-3 h-3 ml-0.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.1}
                    value={globalSpeed}
                    onChange={(e) => handleGlobalSpeedChange(Number(e.target.value))}
                    aria-label="整體速度倍率（即時預覽）"
                    className="flex-1 accent-cyan-400 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => handleGlobalSpeedChange(1.0)}
                    title="點擊重設為 1.0x"
                    className="w-9 text-right text-xs font-mono font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                  >
                    {globalSpeed.toFixed(1)}x
                  </button>
                </div>

                <div className="text-[10px] text-slate-500 leading-relaxed">
                  與下方播放列倍速即時同步，拖曳滑軌可直接播放預覽效果。
                </div>

                <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeDwell}
                      onChange={(e) => setIncludeDwell(e.target.checked)}
                      className="accent-cyan-400 rounded cursor-pointer"
                    />
                    <span>寫入時含停留時間</span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    {isCustomSpeed && (
                      <button
                        type="button"
                        onClick={() => handleGlobalSpeedChange(1.0)}
                        className="px-2 py-1 rounded text-[10px] text-slate-400 hover:text-slate-200 hover:bg-slate-800 cursor-pointer"
                      >
                        重設
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!isCustomSpeed}
                      onClick={() => {
                        const applied = globalSpeed
                        bakeGlobalSpeedToTimeline(includeDwell)
                        showToast(
                          `已將 ${applied.toFixed(1)}x 寫入各區段並重設倍速為 1.0x（可 Ctrl+Z 復原）`
                        )
                      }}
                      className="px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[10px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      寫入各區段
                    </button>
                  </div>
                </div>
              </div>
            )}

            {selectedNodeIds.length >= 2 && <BatchNodesPanel />}
            {selectedSegmentIds.length >= 2 && <BatchSegmentsPanel />}

            {project.nodes.length > 0 &&
              selectedNodeIds.length < 2 &&
              selectedSegmentIds.length < 2 && (
                <div className="text-[10px] text-slate-500 px-0.5">
                  提示：按住 Ctrl 點選多個節點或移動方式可批次編輯 · Ctrl+Z 返回上一步
                </div>
              )}

            {project.nodes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-5 text-center">
                <MapPin className="w-7 h-7 text-cyan-400/80 mx-auto mb-2.5" />
                <div className="text-sm font-medium text-slate-200">尚未匯入旅遊相片</div>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                  點擊上方「匯入相片」或將資料夾拖曳至視窗，系統將自動解析拍攝時間、GPS 與地名並依地點群組建立時間軸節點；亦可點擊「新增途經點」手動規劃路線。
                </p>
                <button
                  type="button"
                  onClick={() => {
                    loadDemoItinerary()
                    useUiStore.getState().seekToTime(0, { pause: true })
                    showToast('已載入台北 → 東京 → 淺草 → 晴空塔 → 溫哥華示範路線')
                  }}
                  className="mt-3.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-cyan-300 transition-colors cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>載入跨太平洋示範路線</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {project.nodes.map((node, idx) => {
                  const nextNode = project.nodes[idx + 1]
                  const segment = nextNode
                    ? segmentByPair.get(`${node.id}->${nextNode.id}`)
                    : undefined

                  return (
                    <React.Fragment key={node.id}>
                      <TimelineNodeCard
                        node={node}
                        index={idx}
                        photos={project.photos}
                      />
                      {nextNode && segment && (
                        <SegmentConnector
                          segment={segment}
                          fromNode={node}
                          toNode={nextNode}
                        />
                      )}
                    </React.Fragment>
                  )
                })}
              </div>
            )}
          </>
        ) : (
          <PendingPhotosTab pendingPhotos={pendingPhotos} />
        )}
      </div>

      {/* Collapsible Live MapLibre Camera Telemetry Footer */}
      <div className="shrink-0 border-t border-slate-800/80 bg-slate-900/60 px-3 py-2">
        <button
          type="button"
          onClick={() => setTelemetryOpen((v) => !v)}
          className="w-full flex items-center justify-between text-xs text-slate-300 cursor-pointer"
        >
          <div className="flex items-center gap-1.5 font-medium">
            <Compass className="w-3.5 h-3.5 text-cyan-400" />
            <span>即時鏡頭狀態</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
              {project.canvas.projection === 'globe' ? '3D Globe' : '2D Mercator'}
            </span>
            {telemetryOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            )}
          </div>
        </button>

        {telemetryOpen && (
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] font-mono">
            <div className="rounded bg-slate-950/80 px-2 py-1 border border-slate-800/70">
              <span className="text-slate-500">Lng </span>
              <span className="text-slate-200">{telemetry.lng.toFixed(4)}°</span>
            </div>
            <div className="rounded bg-slate-950/80 px-2 py-1 border border-slate-800/70">
              <span className="text-slate-500">Lat </span>
              <span className="text-slate-200">{telemetry.lat.toFixed(4)}°</span>
            </div>
            <div className="rounded bg-slate-950/80 px-2 py-1 border border-slate-800/70">
              <span className="text-slate-500">Zoom </span>
              <span className="text-slate-200">{telemetry.zoom.toFixed(2)}</span>
            </div>
            <div className="rounded bg-slate-950/80 px-2 py-1 border border-slate-800/70">
              <span className="text-slate-500">Pitch </span>
              <span className="text-slate-200">{telemetry.pitch.toFixed(1)}°</span>
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
