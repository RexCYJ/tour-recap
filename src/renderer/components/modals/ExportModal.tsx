import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Film,
  FolderOpen,
  Loader2,
  X
} from 'lucide-react'
import { RESOLUTION_MATRIX, getAspectKey } from '@shared/constants/resolutions'
import { buildTimelineSchedule } from '@shared/engine'
import type {
  ExportEncoderOption,
  ExportProgress,
  ExportQualityPreset,
  ExportResult,
  ResolutionPreset,
  VideoEncoderId
} from '@shared/types/export'
import { THEME_CONFIGS } from '@themes/themeConfigs'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

const RESOLUTION_PRESETS: Array<{ id: ResolutionPreset; title: string; badge: string }> = [
  { id: '1080p', title: '1080p', badge: 'Full HD' },
  { id: '1440p', title: '1440p', badge: '2K QHD' },
  { id: '2160p', title: '2160p', badge: '4K UHD' }
]

const FPS_OPTIONS: Array<30 | 60> = [30, 60]

const QUALITY_OPTIONS: Array<{
  id: ExportQualityPreset
  title: string
  hint: string
}> = [
  { id: 'compact', title: '輕量分享', hint: '最小檔案 · 社群傳送' },
  { id: 'balanced', title: '標準平衡', hint: '推薦 · 畫質與體積兼顧' },
  { id: 'high', title: '高畫質', hint: 'CRF 18 · 最高細節' }
]

const HW_ENCODER_PRIORITY: VideoEncoderId[] = ['h264_nvenc', 'h264_qsv', 'h264_amf', 'libx264']

const FALLBACK_ENCODERS: ExportEncoderOption[] = [
  { id: 'libx264', label: 'H.264 軟體編碼 (libx264 · 最高相容性)', hardware: false, available: true }
]

function formatFileSize(bytes?: number): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return null
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`
  }
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s'
  const rounded = Math.ceil(seconds)
  const mins = Math.floor(rounded / 60)
  const secs = rounded % 60
  if (mins === 0) return `${secs}s`
  return `${mins}m ${String(secs).padStart(2, '0')}s`
}

function getPhaseLabel(phase: ExportProgress['phase']): string {
  switch (phase) {
    case 'preparing':
      return '正在初始化離屏渲染視窗與圖磚…'
    case 'rendering':
      return '逐幀渲染並串流編碼中…'
    case 'finalizing':
      return '正在封裝 MP4 索引 (faststart)…'
  }
}

export const ExportModal: React.FC = () => {
  const isOpen = useUiStore((s) => s.exportModalOpen)
  const setExportModalOpen = useUiStore((s) => s.setExportModalOpen)
  const showToast = useUiStore((s) => s.showToast)
  const project = useProjectStore((s) => s.project)

  const [resolution, setResolution] = useState<ResolutionPreset>('1080p')
  const [fps, setFps] = useState<30 | 60>(30)
  const [quality, setQuality] = useState<ExportQualityPreset>('balanced')
  const [encoder, setEncoder] = useState<VideoEncoderId>('libx264')
  const [encoders, setEncoders] = useState<ExportEncoderOption[]>(FALLBACK_ENCODERS)
  const [detectingEncoders, setDetectingEncoders] = useState(false)
  const [autoSelectedHw, setAutoSelectedHw] = useState(false)
  const [outputPath, setOutputPath] = useState('')
  const userPickedEncoderRef = useRef(false)

  const [isExporting, setIsExporting] = useState(false)
  const [isCanceling, setIsCanceling] = useState(false)
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [result, setResult] = useState<ExportResult | null>(null)

  const aspectKey = getAspectKey(project.canvas.aspectRatio, project.canvas.orientation)
  const currentSpec = RESOLUTION_MATRIX[resolution][aspectKey]
  const themeLabel = THEME_CONFIGS[project.canvas.theme].label
  const projectionLabel = project.canvas.projection === 'globe' ? '3D 地球' : '2D 平面'

  const totalDurationSec = useMemo(
    () => buildTimelineSchedule(project).totalDurationSec,
    [project]
  )
  const totalFrames = useMemo(
    () => (project.nodes.length > 0 ? Math.max(1, Math.ceil(totalDurationSec * fps)) : 0),
    [project.nodes.length, totalDurationSec, fps]
  )

  useEffect(() => {
    if (!isOpen) return
    setResult(null)
    setProgress(null)
    setIsCanceling(false)

    let active = true
    setDetectingEncoders(true)
    window.tourRecapAPI.export
      .detectEncoders()
      .then((list) => {
        if (!active || !Array.isArray(list) || list.length === 0) return
        setEncoders(list)
        if (!userPickedEncoderRef.current) {
          const preferred = HW_ENCODER_PRIORITY.find((id) =>
            list.some((opt) => opt.id === id && opt.available)
          )
          const nextId = preferred ?? 'libx264'
          setEncoder(nextId)
          setAutoSelectedHw(nextId !== 'libx264')
        } else if (!list.some((opt) => opt.id === encoder && opt.available)) {
          setEncoder('libx264')
          setAutoSelectedHw(false)
        }
      })
      .catch(() => {
        if (active) setEncoders(FALLBACK_ENCODERS)
      })
      .finally(() => {
        if (active) setDetectingEncoders(false)
      })

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  useEffect(() => {
    if (!isOpen || !window.tourRecapAPI?.export?.onProgress) return
    return window.tourRecapAPI.export.onProgress((next) => {
      setProgress(next)
    })
  }, [isOpen])

  if (!isOpen) return null

  const defaultFileName = `${project.name || 'tour-recap'}-${resolution}-${aspectKey.replace(':', 'x')}.mp4`

  const handleBrowse = async (): Promise<string | null> => {
    const picked = await window.tourRecapAPI.export.pickOutputPath({ defaultFileName })
    if (picked.canceled || !picked.filePath) {
      return null
    }
    setOutputPath(picked.filePath)
    return picked.filePath
  }

  const handleStartExport = async (): Promise<void> => {
    if (project.nodes.length === 0 || isExporting) return

    let targetPath = outputPath.trim()
    if (!targetPath) {
      const picked = await handleBrowse()
      if (!picked) return
      targetPath = picked
    }

    setResult(null)
    setIsCanceling(false)
    setProgress({
      frameIndex: 0,
      totalFrames,
      fpsAvg: 0,
      etaSec: 0,
      phase: 'preparing'
    })
    setIsExporting(true)

    try {
      const res = await window.tourRecapAPI.export.start({
        project,
        config: {
          outputPath: targetPath,
          resolution,
          aspectKey,
          fps,
          encoder,
          quality
        }
      })
      setResult(res)
      if (res.status === 'completed') {
        showToast(`影片匯出完成：${res.width}×${res.height} (${res.totalFrames} 幀)`)
      } else if (res.status === 'canceled') {
        showToast('已取消影片匯出並清理暫存檔')
      } else if (res.error) {
        showToast(`匯出失敗：${res.error}`)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setResult({ status: 'error', error: message })
      showToast(`匯出失敗：${message}`)
    } finally {
      setIsExporting(false)
      setIsCanceling(false)
    }
  }

  const handleCancelExport = async (): Promise<void> => {
    if (!isExporting || isCanceling) return
    setIsCanceling(true)
    await window.tourRecapAPI.export.cancel()
  }

  const handleClose = (): void => {
    if (isExporting) return
    setExportModalOpen(false)
  }

  const percent =
    progress && progress.totalFrames > 0
      ? Math.min(100, Math.round((progress.frameIndex / progress.totalFrames) * 100))
      : 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl rounded-xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">匯出高畫質影片 (MP4)</h2>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={handleClose}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            aria-label="關閉匯出視窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Canvas Summary */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-300">
              <span className="px-1.5 py-0.5 rounded bg-slate-800 font-mono text-cyan-300">
                {aspectKey}
              </span>
              <span>{projectionLabel}</span>
              <span className="text-slate-600">·</span>
              <span>{themeLabel}</span>
            </div>
            <div className="font-mono text-slate-400">
              總長 {formatDuration(totalDurationSec)}（{totalFrames} 幀）
            </div>
          </div>

          {project.nodes.length === 0 ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <div className="font-semibold">時間軸尚無任何地點節點</div>
                <p className="text-amber-200/80 mt-1">
                  請先匯入旅遊相片或新增途經點後，再執行影片匯出。
                </p>
              </div>
            </div>
          ) : isExporting ? (
            <div className="space-y-3 py-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-cyan-200 font-medium">
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-400 shrink-0" />
                  <span>
                    {isCanceling
                      ? '正在安全終止 FFmpeg 並清理殘檔…'
                      : progress
                        ? getPhaseLabel(progress.phase)
                        : '準備中…'}
                  </span>
                </div>
                <span className="font-mono text-slate-200 font-semibold">{percent}%</span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-[width] duration-150"
                  style={{ width: `${percent}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] font-mono text-slate-400 pt-1">
                <div className="rounded border border-slate-800 bg-slate-950/60 px-2.5 py-1.5">
                  <div className="text-slate-500 text-[10px]">進度幀數</div>
                  <div className="text-slate-200 mt-0.5">
                    {progress?.frameIndex ?? 0} / {progress?.totalFrames ?? totalFrames}
                  </div>
                </div>
                <div className="rounded border border-slate-800 bg-slate-950/60 px-2.5 py-1.5">
                  <div className="text-slate-500 text-[10px]">平均速度 (30幀)</div>
                  <div className="text-slate-200 mt-0.5">
                    {progress && progress.fpsAvg > 0 ? `${progress.fpsAvg.toFixed(2)} fps` : '—'}
                  </div>
                </div>
                <div className="rounded border border-slate-800 bg-slate-950/60 px-2.5 py-1.5">
                  <div className="text-slate-500 text-[10px]">預估剩餘時間</div>
                  <div className="text-slate-200 mt-0.5">
                    {progress && progress.etaSec > 0 ? formatDuration(progress.etaSec) : '計算中'}
                  </div>
                </div>
              </div>
            </div>
          ) : result?.status === 'completed' ? (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>影片匯出完成</span>
              </div>
              <div className="font-mono text-[11px] text-slate-200 break-all bg-slate-950/60 rounded px-2.5 py-2 border border-slate-800">
                {result.outputPath}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-300">
                <span>
                  {result.width}×{result.height}
                </span>
                <span>{result.fps} fps</span>
                <span>{result.totalFrames} 幀</span>
                <span>編碼器：{result.encoderUsed}</span>
                {formatFileSize(result.fileSizeBytes) && (
                  <span>檔案大小：{formatFileSize(result.fileSizeBytes)}</span>
                )}
                {typeof result.durationMs === 'number' && (
                  <span>耗時 {formatDuration(result.durationMs / 1000)}</span>
                )}
              </div>
              {result.fellBackToSoftware && (
                <div className="text-[11px] text-amber-300">
                  註：所選硬體編碼器於此解析度初始化失敗，已自動回退至 libx264 軟體編碼。
                </div>
              )}
            </div>
          ) : (
            <>
              {result?.status === 'error' && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <div className="break-words">{result.error}</div>
                </div>
              )}

              {/* Resolution */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">
                  輸出解析度（全偶數像素 · yuv420p）
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {RESOLUTION_PRESETS.map((preset) => {
                    const spec = RESOLUTION_MATRIX[preset.id][aspectKey]
                    const active = resolution === preset.id
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setResolution(preset.id)}
                        className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-cyan-500/80 bg-cyan-500/15 text-cyan-100'
                            : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold">{preset.title}</span>
                          <span className="text-[10px] font-mono text-slate-400">{preset.badge}</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                          {spec.label}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Quality & File Size Preset */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  畫質與檔案大小
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {QUALITY_OPTIONS.map((opt) => {
                    const active = quality === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setQuality(opt.id)}
                        className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-cyan-500/80 bg-cyan-500/15 text-cyan-100'
                            : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-semibold">{opt.title}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{opt.hint}</div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* FPS & Encoder */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">影格率</label>
                  <div className="grid grid-cols-2 gap-2">
                    {FPS_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setFps(opt)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-mono transition-colors cursor-pointer ${
                          fps === opt
                            ? 'border-cyan-500/80 bg-cyan-500/15 text-cyan-100 font-semibold'
                            : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {opt} fps
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-1.5"
                    htmlFor="export-encoder-select"
                  >
                    <Cpu className="w-3.5 h-3.5 text-slate-400" />
                    <span>視訊編碼器</span>
                    {autoSelectedHw && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] text-emerald-300">
                        已自動啟用硬體加速
                      </span>
                    )}
                    {detectingEncoders && (
                      <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
                    )}
                  </label>
                  <select
                    id="export-encoder-select"
                    value={encoder}
                    onChange={(e) => {
                      userPickedEncoderRef.current = true
                      setAutoSelectedHw(false)
                      setEncoder(e.target.value as VideoEncoderId)
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {encoders.map((opt) => (
                      <option key={opt.id} value={opt.id} disabled={!opt.available}>
                        {opt.label}
                        {!opt.available ? '（目前系統不可用）' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Output Path */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="export-output-path">
                  輸出檔案路徑
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="export-output-path"
                    type="text"
                    readOnly
                    value={outputPath}
                    placeholder={`點擊右側瀏覽選擇儲存位置（預設：${defaultFileName}）`}
                    className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleBrowse()}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                    <span>瀏覽…</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  離屏逐幀 BGRA 串流直寫 FFmpeg MP4（bt709 · faststart），零暫存圖檔且自動套用最佳硬體編碼加速。
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 flex items-center justify-between gap-2 bg-slate-950/40">
          <div className="text-[11px] font-mono text-slate-500">
            {currentSpec.label} · {fps} fps · {totalFrames} 幀
          </div>

          <div className="flex items-center gap-2">
            {isExporting ? (
              <button
                type="button"
                disabled={isCanceling}
                onClick={() => void handleCancelExport()}
                className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 disabled:opacity-50 cursor-pointer"
              >
                {isCanceling ? '取消中…' : '取消匯出'}
              </button>
            ) : result?.status === 'completed' ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    result.outputPath &&
                    void window.tourRecapAPI.export.revealInFolder(result.outputPath)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                  <span>在檔案總管中顯示</span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 cursor-pointer"
                >
                  完成
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-3 py-1.5 rounded-md text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  關閉
                </button>
                <button
                  type="button"
                  disabled={project.nodes.length === 0}
                  onClick={() => void handleStartExport()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>開始匯出</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
