import React from 'react'
import { Eye, EyeOff, PanelLeftClose, SlidersHorizontal } from 'lucide-react'
import { RESOLUTION_MATRIX, getAspectKey } from '@shared/constants/resolutions'
import {
  HUD_CORNER_LABELS,
  PHOTO_SIZE_LONG_SIDE_RATIO,
  computePhotoCardRect,
  getPhotoPositionPresetLayout,
  resolveHudCorner,
  resolveValidPhotoPosition
} from '@shared/engine/canvasLayout'
import type { OverlayFontSize, PhotoCardSize } from '@shared/types/project'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

const SIZE_OPTIONS: PhotoCardSize[] = ['S', 'M', 'L']
const FONT_SIZE_OPTIONS: Array<{ id: OverlayFontSize; label: string }> = [
  { id: 'S', label: '小' },
  { id: 'M', label: '中' },
  { id: 'L', label: '大' }
]

const HUD_CORNER_BADGE_POS = {
  'top-left': 'top-1 left-1',
  'top-right': 'top-1 right-1',
  'bottom-left': 'bottom-1 left-1',
  'bottom-right': 'bottom-1 right-1'
} as const

export const CanvasOverlayEditor: React.FC = () => {
  const aspectRatio = useProjectStore((s) => s.project.canvas.aspectRatio)
  const orientation = useProjectStore((s) => s.project.canvas.orientation)
  const showHud = useProjectStore((s) => s.project.canvas.showHud)
  const showAttribution = useProjectStore((s) => s.project.canvas.showAttribution)
  const photoCardSize = useProjectStore((s) => s.project.canvas.photoCardSize)
  const photoCardPosition = useProjectStore((s) => s.project.canvas.photoCardPosition)
  const fontSize = useProjectStore((s) => s.project.canvas.fontSize)

  const setShowHud = useProjectStore((s) => s.setShowHud)
  const setShowAttribution = useProjectStore((s) => s.setShowAttribution)
  const setPhotoCardSize = useProjectStore((s) => s.setPhotoCardSize)
  const setPhotoCardPosition = useProjectStore((s) => s.setPhotoCardPosition)
  const setFontSize = useProjectStore((s) => s.setFontSize)

  const collapsed = useUiStore((s) => s.canvasEditorCollapsed)
  const toggleCanvasEditor = useUiStore((s) => s.toggleCanvasEditor)

  const aspectKey = getAspectKey(aspectRatio, orientation)
  const presetLayout = getPhotoPositionPresetLayout(aspectKey, photoCardSize)
  const activePos = resolveValidPhotoPosition(aspectKey, photoCardSize, photoCardPosition)
  const activeOption = presetLayout.options.find((o) => o.id === activePos)

  const refViewport = RESOLUTION_MATRIX['1080p'][aspectKey]
  const previewLayout = computePhotoCardRect(
    { width: refViewport.width, height: refViewport.height },
    aspectKey,
    photoCardSize,
    activePos,
    4 / 3,
    fontSize
  )
  const autoHudCorner = resolveHudCorner(
    { width: refViewport.width, height: refViewport.height },
    previewLayout.rect,
    fontSize
  )

  if (collapsed) {
    return (
      <aside className="w-10 shrink-0 border-r border-slate-800/90 bg-slate-950/95 flex flex-col items-center py-2.5 select-none">
        <button
          type="button"
          onClick={toggleCanvasEditor}
          className="p-2 rounded-md text-slate-300 hover:bg-slate-800 hover:text-cyan-300 transition-colors cursor-pointer"
          title="展開畫面微調"
          aria-label="展開畫面微調"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </aside>
    )
  }

  // Mini frame aspect dimensions (max 180px wide, 148px tall)
  const frameRatio = refViewport.width / refViewport.height
  let miniW = 180
  let miniH = Math.round(miniW / frameRatio)
  if (miniH > 148) {
    miniH = 148
    miniW = Math.round(miniH * frameRatio)
  }

  return (
    <aside className="w-[220px] shrink-0 border-r border-slate-800/90 bg-slate-950/95 flex flex-col min-h-0 overflow-y-auto select-none">
      {/* Header */}
      <div className="h-11 shrink-0 border-b border-slate-800/80 px-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
          <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
          <span>畫面微調</span>
        </div>
        <button
          type="button"
          onClick={toggleCanvasEditor}
          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
          title="收合畫面微調"
          aria-label="收合畫面微調"
        >
          <PanelLeftClose className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-3 flex flex-col gap-4">
        {/* A: HUD Visibility Toggle */}
        <section className="rounded-lg border border-slate-800/90 bg-slate-900/60 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-200">移動資訊欄</span>
            <button
              type="button"
              onClick={() => setShowHud(!showHud)}
              role="switch"
              aria-checked={showHud}
              aria-label="顯示移動資訊欄"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors cursor-pointer ${
                showHud
                  ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                  : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              {showHud ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>{showHud ? '開啟' : '隱藏'}</span>
            </button>
          </div>
          <div className="text-[10px] text-slate-500 mt-1.5 leading-relaxed">
            {showHud
              ? `自動避讓位置：${HUD_CORNER_LABELS[autoHudCorner]}`
              : '輸出影片與預覽將隱藏資訊欄'}
          </div>
        </section>

        {/* A2: Map Attribution Watermark Toggle */}
        <section className="rounded-lg border border-slate-800/90 bg-slate-900/60 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-200">地圖版權浮水印</span>
            <button
              type="button"
              onClick={() => setShowAttribution(!showAttribution)}
              role="switch"
              aria-checked={showAttribution}
              aria-label="顯示地圖版權浮水印"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors cursor-pointer ${
                showAttribution
                  ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                  : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              {showAttribution ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>{showAttribution ? '開啟' : '隱藏'}</span>
            </button>
          </div>
          <div className="text-[10px] text-slate-500 mt-1.5 leading-relaxed">
            {showAttribution
              ? '顯示 OpenFreeMap / OSM 圖資署名（預覽與匯出同步）'
              : '已隱藏圖資署名浮水印（對外分享影片建議開啟）'}
          </div>
        </section>

        {/* B: Photo Card Size (S / M / L) */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-200">圖片大小</span>
            <span className="text-[10px] font-mono text-slate-500">
              佔長邊 {Math.round(PHOTO_SIZE_LONG_SIDE_RATIO[photoCardSize] * 100)}%
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 bg-slate-900 border border-slate-800 rounded-lg p-1">
            {SIZE_OPTIONS.map((size) => {
              const active = photoCardSize === size
              const pct = Math.round(PHOTO_SIZE_LONG_SIDE_RATIO[size] * 100)
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => setPhotoCardSize(size)}
                  title={`${size} 尺寸（約佔畫面長邊 ${pct}%）`}
                  className={`py-1.5 rounded-md text-center transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent hover:bg-slate-800/70'
                  }`}
                >
                  <div className="text-xs font-bold leading-none">{size}</div>
                  <div className="text-[9px] font-mono opacity-80 mt-0.5">{pct}%</div>
                </button>
              )
            })}
          </div>
        </section>

        {/* B2: Overlay Font Size (S / M / L) */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-200">字體大小</span>
            <span className="text-[10px] text-slate-500">資訊欄 / 圖片文字</span>
          </div>

          <div className="grid grid-cols-3 gap-1 bg-slate-900 border border-slate-800 rounded-lg p-1">
            {FONT_SIZE_OPTIONS.map((opt) => {
              const active = fontSize === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFontSize(opt.id)}
                  title={`字體大小：${opt.label} (${opt.id})`}
                  className={`py-1.5 rounded-md text-center transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/50'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent hover:bg-slate-800/70'
                  }`}
                >
                  <div className="text-xs font-bold leading-none">{opt.id}</div>
                  <div className="text-[9px] opacity-80 mt-0.5">{opt.label}</div>
                </button>
              )
            })}
          </div>
        </section>

        {/* C: Dynamic Photo Card Position Selector */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-200">圖片位置</span>
            <span className="text-[10px] font-mono text-cyan-300">{aspectKey}</span>
          </div>

          <div className="rounded-lg border border-slate-800/90 bg-slate-900/50 p-2.5 flex flex-col items-center gap-2">
            {/* Aspect-matched mini canvas selector */}
            <div
              style={{ width: `${miniW}px`, height: `${miniH}px` }}
              className="relative rounded border border-slate-700/80 bg-slate-950 overflow-hidden"
            >
              {/* Subtle auto-avoided HUD dot indicator */}
              {showHud && (
                <span
                  title={`資訊欄自動避讓至${HUD_CORNER_LABELS[autoHudCorner]}`}
                  className={`pointer-events-none absolute w-3 h-1.5 rounded-[1px] bg-amber-400/90 border border-amber-200/70 z-10 ${HUD_CORNER_BADGE_POS[autoHudCorner]}`}
                />
              )}

              {presetLayout.mode === 'grid-3x3' && (
                <div className="w-full h-full grid grid-cols-3 grid-rows-3 gap-1 p-1.5">
                  {presetLayout.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPhotoCardPosition(opt.id)}
                      title={opt.label}
                      className={`rounded-[3px] border transition-colors cursor-pointer ${
                        activePos === opt.id
                          ? 'bg-cyan-400/35 border-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.4)]'
                          : 'bg-slate-800/60 border-slate-700/80 hover:bg-slate-700/80'
                      }`}
                    />
                  ))}
                </div>
              )}

              {presetLayout.mode === 'corners-2x2' && (
                <div className="w-full h-full grid grid-cols-2 grid-rows-2 gap-2 p-2">
                  {presetLayout.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPhotoCardPosition(opt.id)}
                      title={opt.label}
                      className={`rounded-[3px] border transition-colors cursor-pointer ${
                        activePos === opt.id
                          ? 'bg-cyan-400/35 border-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.4)]'
                          : 'bg-slate-800/60 border-slate-700/80 hover:bg-slate-700/80'
                      }`}
                    />
                  ))}
                </div>
              )}

              {presetLayout.mode === 'horizontal-2' && (
                <div className="w-full h-full grid grid-cols-2 gap-2 p-2">
                  {presetLayout.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPhotoCardPosition(opt.id)}
                      title={opt.label}
                      className={`rounded-[3px] border text-[10px] font-medium transition-colors cursor-pointer ${
                        activePos === opt.id
                          ? 'bg-cyan-400/35 border-cyan-300 text-cyan-100 shadow-[0_0_8px_rgba(34,211,238,0.4)]'
                          : 'bg-slate-800/60 border-slate-700/80 text-slate-400 hover:bg-slate-700/80'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {presetLayout.mode === 'vertical-2' && (
                <div className="w-full h-full grid grid-rows-2 gap-2 p-2">
                  {presetLayout.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPhotoCardPosition(opt.id)}
                      title={opt.label}
                      className={`rounded-[3px] border text-[10px] font-medium transition-colors cursor-pointer ${
                        activePos === opt.id
                          ? 'bg-cyan-400/35 border-cyan-300 text-cyan-100 shadow-[0_0_8px_rgba(34,211,238,0.4)]'
                          : 'bg-slate-800/60 border-slate-700/80 text-slate-400 hover:bg-slate-700/80'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {presetLayout.mode === 'horizontal-3' && (
                <div className="relative w-full h-full">
                  {presetLayout.options.map((opt, idx) => {
                    const leftPct = (idx + 1) * 25
                    const isSelected = activePos === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPhotoCardPosition(opt.id)}
                        title={opt.label}
                        style={{ left: `${leftPct}%`, transform: 'translateX(-50%)' }}
                        className="absolute top-1.5 bottom-1.5 w-8 flex flex-col items-center justify-center group cursor-pointer"
                      >
                        <span
                          className={`w-[2px] h-full rounded-full transition-colors ${
                            isSelected
                              ? 'bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.8)]'
                              : 'bg-slate-700 group-hover:bg-slate-500'
                          }`}
                        />
                        <span
                          className={`absolute w-5 h-7 rounded-[2px] border transition-colors ${
                            isSelected
                              ? 'bg-cyan-400/40 border-cyan-200'
                              : 'bg-slate-800/80 border-slate-600 group-hover:border-slate-400'
                          }`}
                        />
                      </button>
                    )
                  })}
                </div>
              )}

              {presetLayout.mode === 'vertical-3' && (
                <div className="relative w-full h-full">
                  {presetLayout.options.map((opt, idx) => {
                    const topPct = (idx + 1) * 25
                    const isSelected = activePos === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPhotoCardPosition(opt.id)}
                        title={opt.label}
                        style={{ top: `${topPct}%`, transform: 'translateY(-50%)' }}
                        className="absolute left-1.5 right-1.5 h-8 flex items-center justify-center group cursor-pointer"
                      >
                        <span
                          className={`h-[2px] w-full rounded-full transition-colors ${
                            isSelected
                              ? 'bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.8)]'
                              : 'bg-slate-700 group-hover:bg-slate-500'
                          }`}
                        />
                        <span
                          className={`absolute h-5 w-8 rounded-[2px] border transition-colors ${
                            isSelected
                              ? 'bg-cyan-400/40 border-cyan-200'
                              : 'bg-slate-800/80 border-slate-600 group-hover:border-slate-400'
                          }`}
                        />
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="w-full flex items-center justify-between text-[10px] px-0.5">
              <span className="text-slate-300 font-medium">{activeOption?.label ?? activePos}</span>
              <span className="inline-flex items-center gap-1 text-slate-500">
                <span className="w-2 h-1 rounded-[1px] bg-amber-400/90 inline-block" />
                <span>資訊欄</span>
              </span>
            </div>
          </div>

          <p className="text-[10px] text-slate-500 leading-relaxed">
            圖片保留 10% 邊界間距，停留時地圖焦點與資訊欄將自動避開圖片。
          </p>
        </section>
      </div>
    </aside>
  )
}
