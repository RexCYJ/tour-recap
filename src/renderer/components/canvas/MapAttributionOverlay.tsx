import React from 'react'
import { getAspectKey } from '@shared/constants/resolutions'
import {
  computePhotoCardRect,
  computePhotoOverlayScale,
  resolveHudCorner
} from '@shared/engine/canvasLayout'
import type { TourProject } from '@shared/types/project'
import type { FrameState, HudCorner } from '@shared/types/timeline'
import { resolveMapAttributionText } from '@shared/utils/security'
import { THEME_CONFIGS } from '@themes/themeConfigs'
import { useProjectStore } from '@renderer/store/useProjectStore'

interface MapAttributionOverlayProps {
  frameState: FrameState | null
  frameWidth: number
  frameHeight: number
  projectOverride?: TourProject
}

export const MapAttributionOverlay: React.FC<MapAttributionOverlayProps> = ({
  frameState,
  frameWidth,
  frameHeight,
  projectOverride
}) => {
  const storeProject = useProjectStore((s) => s.project)
  const project = projectOverride ?? storeProject
  const canvas = project.canvas

  if (!canvas.showAttribution) {
    return null
  }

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
  const hudCorner: HudCorner = isTimelineFrame
    ? frameState.hud.corner
    : resolveHudCorner(
        { width: frameWidth, height: frameHeight },
        fallbackPhotoLayout.rect,
        canvas.fontSize
      )

  // Avoid overlapping the HUD when HUD sits in the bottom-right corner
  const alignLeft = canvas.showHud && hudCorner === 'bottom-right'

  const uiScale = computePhotoOverlayScale({ width: frameWidth, height: frameHeight })
  const edgePx = Math.max(4, Math.round(8 * uiScale))
  const fontSizePx = Math.max(8, Number((10 * uiScale).toFixed(2)))

  const themeConfig = THEME_CONFIGS[canvas.theme]
  const text = resolveMapAttributionText(project.map.styleUrl)

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <div
        style={{
          bottom: `${edgePx}px`,
          left: alignLeft ? `${edgePx}px` : undefined,
          right: alignLeft ? undefined : `${edgePx}px`,
          fontSize: `${fontSizePx}px`,
          color: themeConfig.hud.subtextColor,
          fontFamily: themeConfig.fonts.body,
          textShadow: `0 1px 2px ${themeConfig.mapPalette.labelHalo}`,
          opacity: 0.72,
          lineHeight: 1.2
        }}
        className="absolute whitespace-nowrap"
      >
        {text}
      </div>
    </div>
  )
}
