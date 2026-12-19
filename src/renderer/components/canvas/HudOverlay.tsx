import React from 'react'
import rococoDiamondDivider from '@assets/themes/svg/rococo-diamond-divider.svg'
import { THEME_CONFIGS } from '@themes/themeConfigs'
import { getAspectKey } from '@shared/constants/resolutions'
import { TRANSPORT_MODES } from '@shared/constants/transport'
import {
  computeHudScale,
  computePhotoCardRect,
  computeSafeMarginPx,
  resolveHudCorner
} from '@shared/engine/canvasLayout'
import type { TourProject } from '@shared/types/project'
import type { FrameState, HudCorner } from '@shared/types/timeline'
import { formatCoordinate } from '@shared/utils/geo'
import { useProjectStore } from '@renderer/store/useProjectStore'
import { useUiStore } from '@renderer/store/useUiStore'

interface HudOverlayProps {
  frameState: FrameState | null
  frameWidth: number
  frameHeight: number
  projectOverride?: TourProject
}

const CORNER_ORIGIN: Record<HudCorner, string> = {
  'top-left': 'top left',
  'top-right': 'top right',
  'bottom-left': 'bottom left',
  'bottom-right': 'bottom right'
}

function formatHudDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  frameState,
  frameWidth,
  frameHeight,
  projectOverride
}) => {
  const storeProject = useProjectStore((s) => s.project)
  const project = projectOverride ?? storeProject
  const canvas = project.canvas
  const nodes = project.nodes
  const selectedNodeId = useUiStore((s) => s.selectedNodeId)
  const telemetry = useUiStore((s) => s.cameraTelemetry)

  if (!canvas.showHud) {
    return null
  }

  const combinedScale = computeHudScale({ width: frameWidth, height: frameHeight }, canvas.fontSize)
  const themeConfig = THEME_CONFIGS[canvas.theme]
  const hudTheme = themeConfig.hud
  const margin = computeSafeMarginPx({ width: frameWidth, height: frameHeight })

  const isTimelineFrame = frameState !== null && frameState.phase !== 'EMPTY'
  const aspectKey = getAspectKey(canvas.aspectRatio, canvas.orientation)
  const fallbackPhotoLayout = computePhotoCardRect(
    { width: frameWidth, height: frameHeight },
    aspectKey,
    canvas.photoCardSize,
    canvas.photoCardPosition,
    4 / 3,
    canvas.fontSize
  )
  const corner: HudCorner = isTimelineFrame
    ? frameState.hud.corner
    : resolveHudCorner(
        { width: frameWidth, height: frameHeight },
        fallbackPhotoLayout.rect,
        canvas.fontSize
      )

  const activeNode =
    nodes.find((n) => n.id === selectedNodeId) ?? (nodes.length > 0 ? nodes[0] : null)

  let phaseTag: string = hudTheme.tagLabel
  if (isTimelineFrame) {
    if (frameState.phase === 'TRAVEL') {
      const modeLabel = frameState.vehicle
        ? TRANSPORT_MODES[frameState.vehicle.mode].label
        : '移動中'
      phaseTag = `${modeLabel} · Z ${frameState.camera.zoom.toFixed(1)}`
    } else if (frameState.phase === 'OVERVIEW') {
      phaseTag = `行程總覽 · Z ${frameState.camera.zoom.toFixed(1)}`
    } else {
      phaseTag = `停留 · Z ${frameState.camera.zoom.toFixed(1)}`
    }
  }

  const displayPlace = isTimelineFrame
    ? frameState.hud.placeName
    : activeNode
      ? activeNode.placeName
      : '等待匯入相片建立足跡'

  const displayTimestamp = isTimelineFrame ? frameState.hud.timestamp : activeNode?.timestamp
  const displayCoord = isTimelineFrame ? frameState.hud.coordinate : activeNode?.coordinate ?? null

  // Constrain unscaled width so scaled box stays within estimateHudRect bounds
  const safeMaxUnscaledWidth = Math.max(
    160,
    Math.min(340, Math.floor(Math.max(80, frameWidth - margin * 2) / combinedScale))
  )

  const cornerPositionStyle: React.CSSProperties = {
    top: corner.startsWith('top') ? `${margin}px` : undefined,
    bottom: corner.startsWith('bottom') ? `${margin}px` : undefined,
    left: corner.endsWith('left') ? `${margin}px` : undefined,
    right: corner.endsWith('right') ? `${margin}px` : undefined,
    maxWidth: `${safeMaxUnscaledWidth}px`,
    transform: `scale(${combinedScale.toFixed(3)})`,
    transformOrigin: CORNER_ORIGIN[corner],
    opacity: isTimelineFrame ? frameState.hud.opacity : 1,
    background: hudTheme.background,
    border: hudTheme.border,
    borderRadius: hudTheme.borderRadius,
    boxShadow: hudTheme.boxShadow,
    color: hudTheme.textColor,
    fontFamily: hudTheme.fontFamily,
    letterSpacing: hudTheme.letterSpacing
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <div
        style={cornerPositionStyle}
        className="absolute px-3 py-2 backdrop-blur-sm"
      >
        <div className="flex items-center gap-2">
          <span
            style={{ backgroundColor: hudTheme.accentColor }}
            className={
              canvas.theme === 'rococo'
                ? 'w-1.5 h-1.5 rotate-45 inline-block shrink-0'
                : 'w-2 h-2 rounded-full inline-block shrink-0'
            }
          />
          <span
            style={{
              fontFamily: hudTheme.headingFontFamily,
              color: hudTheme.subtextColor,
              fontSize: `${hudTheme.tagFontPx}px`
            }}
            className="font-semibold tracking-wider uppercase truncate leading-tight"
          >
            {phaseTag}
          </span>
        </div>

        {canvas.theme === 'rococo' && (
          <img
            src={rococoDiamondDivider}
            alt=""
            className="w-full h-2.5 my-0.5 object-contain opacity-90 block"
          />
        )}

        {displayCoord && displayTimestamp ? (
          <>
            <div
              style={{
                fontWeight: themeConfig.fonts.bodyWeight,
                fontFamily: hudTheme.fontFamily,
                fontSize: `${hudTheme.placeFontPx}px`
              }}
              className="mt-0.5 truncate leading-snug"
            >
              {displayPlace}
            </div>
            <div
              style={{
                color: hudTheme.subtextColor,
                fontFamily: hudTheme.subFontFamily,
                fontStyle: canvas.theme === 'rococo' ? 'italic' : 'normal',
                fontSize: `${hudTheme.subFontPx}px`,
                letterSpacing:
                  canvas.theme === 'tech' || canvas.theme === 'original' ? '0em' : undefined
              }}
              className="mt-0.5 truncate leading-tight"
            >
              {isTimelineFrame && frameState.hud.subtitle
                ? frameState.hud.subtitle
                : `${formatHudDate(displayTimestamp)} · ${formatCoordinate(displayCoord)}`}
            </div>
          </>
        ) : (
          <>
            <div
              style={{
                fontWeight: themeConfig.fonts.bodyWeight,
                fontSize: `${hudTheme.placeFontPx}px`
              }}
              className="mt-0.5 truncate leading-snug"
            >
              {displayPlace}
            </div>
            <div
              style={{
                color: hudTheme.subtextColor,
                fontFamily: hudTheme.subFontFamily,
                fontStyle: canvas.theme === 'rococo' ? 'italic' : 'normal',
                fontSize: `${hudTheme.subFontPx}px`,
                letterSpacing:
                  canvas.theme === 'tech' || canvas.theme === 'original' ? '0em' : undefined
              }}
              className="mt-0.5 truncate leading-tight"
            >
              {telemetry.lat.toFixed(2)}°N, {telemetry.lng.toFixed(2)}°E · Z {telemetry.zoom.toFixed(1)} ·{' '}
              {canvas.projection === 'globe' ? '3D Globe' : '2D Mercator'}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
