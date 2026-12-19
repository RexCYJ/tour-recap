import React from 'react'
import { ImageOff } from 'lucide-react'
import diaryWashiPeach from '@assets/themes/svg/diary-washi-peach.svg'
import diaryWashiSage from '@assets/themes/svg/diary-washi-sage.svg'
import diaryWashiSky from '@assets/themes/svg/diary-washi-sky.svg'
import retroPostmark from '@assets/themes/svg/retro-postmark.svg'
import rococoFiligreeCorner from '@assets/themes/svg/rococo-filigree-corner.svg'
import techReticleCorner from '@assets/themes/svg/tech-reticle-corner.svg'
import { THEME_CONFIGS, getDiarySeededStyle } from '@themes/themeConfigs'
import { getAspectKey } from '@shared/constants/resolutions'
import { computePhotoCardRect, computePhotoOverlayScale } from '@shared/engine/canvasLayout'
import type { OverlayFontSize, TourProject } from '@shared/types/project'
import type { FrameState } from '@shared/types/timeline'
import { formatCoordinate } from '@shared/utils/geo'
import { getMediaUrl } from '@shared/utils/mediaUrl'
import { useProjectStore } from '@renderer/store/useProjectStore'

const WASHI_TAPES = [diaryWashiPeach, diaryWashiSage, diaryWashiSky] as const

const CAPTION_FONT_SIZES: Record<
  OverlayFontSize,
  { placePx: number; datePx: number; badgePx: number }
> = {
  S: { placePx: 15, datePx: 12, badgePx: 12 },
  M: { placePx: 18.5, datePx: 14.5, badgePx: 13.5 },
  L: { placePx: 22.5, datePx: 17.5, badgePx: 15.5 }
}

interface PhotoCardOverlayProps {
  frameState: FrameState | null
  frameWidth: number
  frameHeight: number
  projectOverride?: TourProject
}

function formatPhotoTimestamp(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatPostmarkDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`
}

export const PhotoCardOverlay: React.FC<PhotoCardOverlayProps> = ({
  frameState,
  frameWidth,
  frameHeight,
  projectOverride
}) => {
  const storeProject = useProjectStore((s) => s.project)
  const project = projectOverride ?? storeProject
  const photos = project.photos
  const nodes = project.nodes
  const canvas = project.canvas

  if (!frameState || frameState.activePhotos.length === 0) {
    return null
  }

  const aspectKey = getAspectKey(canvas.aspectRatio, canvas.orientation)
  const themeConfig = THEME_CONFIGS[canvas.theme]
  const cardTheme = themeConfig.card
  const nodeMap = new Map(nodes.map((n) => [n.id, n]))
  const uiScale = computePhotoOverlayScale({ width: frameWidth, height: frameHeight })
  const techChamferPx = Math.max(2, Number((12 * uiScale).toFixed(2)))
  const scaledClipPath =
    canvas.theme === 'tech' && cardTheme.clipPath
      ? `polygon(${techChamferPx}px 0, calc(100% - ${techChamferPx}px) 0, 100% ${techChamferPx}px, 100% calc(100% - ${techChamferPx}px), calc(100% - ${techChamferPx}px) 100%, ${techChamferPx}px 100%, 0 calc(100% - ${techChamferPx}px), 0 ${techChamferPx}px)`
      : cardTheme.clipPath
  const reticleSizePx = Math.max(4, Number((16 * uiScale).toFixed(2)))
  const filigreeSizePx = Math.max(6, Number((24 * uiScale).toFixed(2)))
  const cornerInsetPx = Number((4 * uiScale).toFixed(2))
  const rococoInsetPx = Number((2 * uiScale).toFixed(2))
  const postmarkWidthPx = Number((64 * uiScale).toFixed(2))
  const postmarkHeightPx = Number((32 * uiScale).toFixed(2))
  const postmarkOffsetPx = Number((6 * uiScale).toFixed(2))
  const postmarkFontPx = Math.max(3, 5.5 * uiScale).toFixed(2)
  const postmarkLeftPx = Number((4 * uiScale).toFixed(2))

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
      {frameState.activePhotos.map((item) => {
        const photo = photos[item.photoId]
        if (!photo) return null

        const node = nodeMap.get(item.nodeId)
        const mediaUrl = getMediaUrl(photo.previewKey || photo.thumbKey)
        const photoAspect =
          photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 4 / 3

        const layout = computePhotoCardRect(
          { width: frameWidth, height: frameHeight },
          aspectKey,
          canvas.photoCardSize,
          canvas.photoCardPosition,
          photoAspect,
          canvas.fontSize
        )
        const captionFont = CAPTION_FONT_SIZES[canvas.fontSize]
        const diarySeed = canvas.theme === 'diary' ? getDiarySeededStyle(item.nodeId) : null
        const placeFontPx = Math.max(4, captionFont.placePx * cardTheme.placeFontScale * uiScale)
        const subFontPx = Math.max(4, captionFont.datePx * cardTheme.subFontScale * uiScale)
        const badgeFontPx = Math.max(4, captionFont.badgePx * cardTheme.badgeFontScale * uiScale)
        const extraBottomPadPx = cardTheme.extraBottomPadPx * uiScale
        const captionInsetXPx = cardTheme.captionInsetX * uiScale
        const captionPadTopPx = 4 * uiScale
        const captionPadBottomPx = 2 * uiScale
        const captionGapPx = 2 * uiScale
        const captionSubGapPx = 8 * uiScale
        const effectiveCaptionHeight = Math.max(
          layout.captionHeight,
          placeFontPx * 1.2 + subFontPx * 1.15 + captionPadTopPx + captionPadBottomPx + captionGapPx
        )

        const outerStyle: React.CSSProperties = {
          left: `${layout.rect.x}px`,
          top: `${layout.rect.y}px`,
          width: `${layout.rect.width}px`,
          height: `${layout.rect.height}px`,
          opacity: item.opacity,
          transform: `translate3d(0, ${(item.offsetY * uiScale).toFixed(2)}px, 0) scale(${item.scale.toFixed(4)}) rotate(${item.rotationDeg}deg)`
        }

        const frameStyle: React.CSSProperties = {
          paddingTop: `${layout.paddingPx}px`,
          paddingRight: `${layout.paddingPx}px`,
          paddingBottom: `${(layout.paddingPx + extraBottomPadPx).toFixed(2)}px`,
          paddingLeft: `${layout.paddingPx}px`,
          background: cardTheme.frameBackground,
          border: cardTheme.border,
          borderRadius: cardTheme.borderRadius,
          boxShadow: cardTheme.boxShadow,
          clipPath: scaledClipPath
        }

        const coordText = photo.gps
          ? formatCoordinate(photo.gps)
          : node
            ? formatCoordinate(node.coordinate)
            : ''

        return (
          <div
            key={`${item.nodeId}:${item.photoId}`}
            style={outerStyle}
            className="absolute overflow-visible"
          >
            {/* Card body */}
            <div
              style={frameStyle}
              className="relative w-full h-full flex flex-col justify-between overflow-hidden"
            >
              {/* Inner decorative double border for retro / rococo */}
              {cardTheme.innerBorder && (
                <div
                  style={{
                    border: cardTheme.innerBorder,
                    inset: `${Math.max(1.5, layout.paddingPx * 0.48).toFixed(2)}px`
                  }}
                  className="pointer-events-none absolute z-20 rounded-[1px]"
                />
              )}

              {/* Photo area */}
              <div className="relative overflow-hidden rounded-[2px] bg-slate-950/20 flex-1 min-h-0">
                {photo.missing ? (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900/80 text-slate-300 gap-1 p-2">
                    <ImageOff className="w-5 h-5 text-amber-400" />
                    <span className="text-[10px] font-medium truncate max-w-full">
                      原圖遺失：{photo.fileName}
                    </span>
                  </div>
                ) : (
                  <img
                    src={mediaUrl}
                    alt={photo.fileName}
                    style={{
                      height: '100%',
                      filter: cardTheme.imageFilter
                    }}
                    className="w-full object-cover block"
                    decoding="sync"
                  />
                )}

                {item.totalInNode > 1 && (
                  <span
                    style={{
                      top: `${(6 * uiScale).toFixed(2)}px`,
                      right: `${(6 * uiScale).toFixed(2)}px`,
                      padding: `${(2 * uiScale).toFixed(2)}px ${(6 * uiScale).toFixed(2)}px`,
                      fontSize: `${badgeFontPx.toFixed(2)}px`,
                      background: cardTheme.badgeBackground,
                      border: cardTheme.badgeBorder,
                      color: cardTheme.badgeTextColor,
                      fontFamily: cardTheme.subFontFamily
                    }}
                    className="absolute rounded font-semibold leading-tight"
                  >
                    {item.orderIndex + 1} / {item.totalInNode}
                  </span>
                )}

                {/* Retro postmark stamp anchored top-left inside photo frame so it never covers caption text */}
                {canvas.theme === 'retro' && (
                  <div
                    style={{
                      top: `${postmarkOffsetPx}px`,
                      left: `${postmarkOffsetPx}px`,
                      transform: 'rotate(-11deg)'
                    }}
                    className="pointer-events-none absolute z-20 opacity-80 flex items-center"
                  >
                    <div
                      style={{ width: `${postmarkWidthPx}px`, height: `${postmarkHeightPx}px` }}
                      className="relative flex items-center justify-center"
                    >
                      <img
                        src={retroPostmark}
                        alt=""
                        className="w-full h-full object-contain block"
                      />
                      <span
                        style={{
                          left: `${postmarkLeftPx}px`,
                          fontSize: `${postmarkFontPx}px`,
                          fontFamily: cardTheme.subFontFamily,
                          color: '#8C2F2B'
                        }}
                        className="absolute font-bold tracking-tight"
                      >
                        {formatPostmarkDate(photo.capturedAt)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Two-line Caption area: place name top-left, timestamp bottom-right (tech includes coord on bottom-left) */}
              <div
                style={{
                  minHeight: `${effectiveCaptionHeight.toFixed(2)}px`,
                  paddingTop: `${captionPadTopPx.toFixed(2)}px`,
                  paddingBottom: `${captionPadBottomPx.toFixed(2)}px`,
                  paddingLeft: `${captionInsetXPx.toFixed(2)}px`,
                  paddingRight: `${captionInsetXPx.toFixed(2)}px`,
                  gap: `${captionGapPx.toFixed(2)}px`
                }}
                className="shrink-0 flex flex-col justify-between relative z-10"
              >
                <div
                  style={{
                    fontSize: `${placeFontPx.toFixed(2)}px`,
                    color: cardTheme.captionColor,
                    fontFamily: cardTheme.captionFontFamily,
                    fontWeight: cardTheme.bodyFontWeight,
                    letterSpacing: cardTheme.letterSpacing
                  }}
                  className="w-full text-left truncate leading-snug"
                >
                  {node?.placeName ?? photo.fileName}
                </div>

                <div
                  style={{
                    fontSize: `${subFontPx.toFixed(2)}px`,
                    gap: `${captionSubGapPx.toFixed(2)}px`,
                    color: cardTheme.subtextColor,
                    fontFamily: cardTheme.subFontFamily,
                    fontStyle: canvas.theme === 'rococo' ? 'italic' : 'normal'
                  }}
                  className={`w-full flex items-baseline leading-tight ${
                    canvas.theme === 'tech' && coordText ? 'justify-between' : 'justify-end'
                  }`}
                >
                  {canvas.theme === 'tech' && coordText && (
                    <span className="truncate min-w-0 opacity-85 text-left">{coordText}</span>
                  )}
                  <span className="shrink-0 text-right">
                    {formatPhotoTimestamp(photo.capturedAt)}
                  </span>
                </div>
              </div>

              {/* Tech reticle corners */}
              {canvas.theme === 'tech' && (
                <>
                  <img
                    src={techReticleCorner}
                    alt=""
                    style={{
                      top: `${cornerInsetPx}px`,
                      left: `${cornerInsetPx}px`,
                      width: `${reticleSizePx}px`,
                      height: `${reticleSizePx}px`
                    }}
                    className="pointer-events-none absolute z-30 opacity-90"
                  />
                  <img
                    src={techReticleCorner}
                    alt=""
                    style={{
                      top: `${cornerInsetPx}px`,
                      right: `${cornerInsetPx}px`,
                      width: `${reticleSizePx}px`,
                      height: `${reticleSizePx}px`,
                      transform: 'scaleX(-1)'
                    }}
                    className="pointer-events-none absolute z-30 opacity-90"
                  />
                  <img
                    src={techReticleCorner}
                    alt=""
                    style={{
                      bottom: `${cornerInsetPx}px`,
                      left: `${cornerInsetPx}px`,
                      width: `${reticleSizePx}px`,
                      height: `${reticleSizePx}px`,
                      transform: 'scaleY(-1)'
                    }}
                    className="pointer-events-none absolute z-30 opacity-90"
                  />
                  <img
                    src={techReticleCorner}
                    alt=""
                    style={{
                      bottom: `${cornerInsetPx}px`,
                      right: `${cornerInsetPx}px`,
                      width: `${reticleSizePx}px`,
                      height: `${reticleSizePx}px`,
                      transform: 'scale(-1, -1)'
                    }}
                    className="pointer-events-none absolute z-30 opacity-90"
                  />
                </>
              )}

              {/* Rococo filigree corners */}
              {canvas.theme === 'rococo' && (
                <>
                  <img
                    src={rococoFiligreeCorner}
                    alt=""
                    style={{
                      top: `${rococoInsetPx}px`,
                      left: `${rococoInsetPx}px`,
                      width: `${filigreeSizePx}px`,
                      height: `${filigreeSizePx}px`
                    }}
                    className="pointer-events-none absolute z-30"
                  />
                  <img
                    src={rococoFiligreeCorner}
                    alt=""
                    style={{
                      top: `${rococoInsetPx}px`,
                      right: `${rococoInsetPx}px`,
                      width: `${filigreeSizePx}px`,
                      height: `${filigreeSizePx}px`,
                      transform: 'scaleX(-1)'
                    }}
                    className="pointer-events-none absolute z-30"
                  />
                  <img
                    src={rococoFiligreeCorner}
                    alt=""
                    style={{
                      bottom: `${rococoInsetPx}px`,
                      left: `${rococoInsetPx}px`,
                      width: `${filigreeSizePx}px`,
                      height: `${filigreeSizePx}px`,
                      transform: 'scaleY(-1)'
                    }}
                    className="pointer-events-none absolute z-30"
                  />
                  <img
                    src={rococoFiligreeCorner}
                    alt=""
                    style={{
                      bottom: `${rococoInsetPx}px`,
                      right: `${rococoInsetPx}px`,
                      width: `${filigreeSizePx}px`,
                      height: `${filigreeSizePx}px`,
                      transform: 'scale(-1, -1)'
                    }}
                    className="pointer-events-none absolute z-30"
                  />
                </>
              )}

            </div>

            {/* Diary deterministic washi tape overlapping top edge */}
            {canvas.theme === 'diary' && diarySeed && (
              <img
                src={WASHI_TAPES[diarySeed.tapeIndex]}
                alt=""
                style={{
                  transform: `translate(-50%, -48%) rotate(${diarySeed.tapeTiltDeg}deg)`,
                  width: `${Math.max(54 * uiScale, Math.min(92 * uiScale, layout.rect.width * 0.34)).toFixed(2)}px`
                }}
                className="pointer-events-none absolute top-0 left-1/2 z-40 drop-shadow-sm select-none"
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
