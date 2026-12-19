import type { AspectKey } from '../types/export'
import type { OverlayFontSize, PhotoCardPosition, PhotoCardSize } from '../types/project'
import type { CameraPadding, HudCorner, ViewportSize } from '../types/timeline'
import { clamp } from './sphericalMath'

export const PHOTO_SIZE_LONG_SIDE_RATIO: Record<PhotoCardSize, number> = {
  S: 0.4,
  M: 0.5,
  L: 0.6
}

export const OVERLAY_FONT_SIZE_SCALE: Record<OverlayFontSize, number> = {
  S: 1.0,
  M: 1.2,
  L: 1.4
}

export const PHOTO_EDGE_MARGIN_RATIO = 0.1
export const PHOTO_OVERLAY_REFERENCE_SHORT_SIDE = 720

/**
 * Aspect-balanced, strictly scale-invariant reference size:
 * - 16:9 / 9:16 -> 1.000 * min(W, H) (exact)
 * - 4:3  / 3:4  -> 0.866 * min(W, H)
 * - 1:1         -> 0.750 * min(W, H) (prevents oversized text on square frames)
 */
export function computeViewportScaleBase(viewport: ViewportSize): number {
  const W = Math.max(1, viewport.width)
  const H = Math.max(1, viewport.height)
  const minSide = Math.min(W, H)
  return Math.min(minSide, 0.75 * Math.sqrt(W * H))
}

export function computePhotoOverlayScale(viewport: ViewportSize): number {
  return Math.max(0.25, computeViewportScaleBase(viewport) / PHOTO_OVERLAY_REFERENCE_SHORT_SIDE)
}

export const ZERO_CAMERA_PADDING: CameraPadding = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0
}

export const HUD_CORNER_LABELS: Record<HudCorner, string> = {
  'top-left': '左上角',
  'top-right': '右上角',
  'bottom-left': '左下角',
  'bottom-right': '右下角'
}

export interface PhotoPositionOption {
  id: PhotoCardPosition
  label: string
  col: number
  row: number
}

export interface PhotoPositionPresetLayout {
  mode:
    | 'grid-3x3'
    | 'corners-2x2'
    | 'horizontal-2'
    | 'vertical-2'
    | 'horizontal-3'
    | 'vertical-3'
  options: PhotoPositionOption[]
}

export interface LayoutRect {
  x: number
  y: number
  width: number
  height: number
}

const GRID_3X3_OPTIONS: PhotoPositionOption[] = [
  { id: 'top-left', label: '左上', col: 0, row: 0 },
  { id: 'top-center', label: '中上', col: 1, row: 0 },
  { id: 'top-right', label: '右上', col: 2, row: 0 },
  { id: 'middle-left', label: '左中', col: 0, row: 1 },
  { id: 'center', label: '正中', col: 1, row: 1 },
  { id: 'middle-right', label: '右中', col: 2, row: 1 },
  { id: 'bottom-left', label: '左下', col: 0, row: 2 },
  { id: 'bottom-center', label: '中下', col: 1, row: 2 },
  { id: 'bottom-right', label: '右下', col: 2, row: 2 }
]

const CORNERS_2X2_OPTIONS: PhotoPositionOption[] = [
  { id: 'top-left', label: '左上角', col: 0, row: 0 },
  { id: 'top-right', label: '右上角', col: 1, row: 0 },
  { id: 'bottom-left', label: '左下角', col: 0, row: 1 },
  { id: 'bottom-right', label: '右下角', col: 1, row: 1 }
]

const HORIZONTAL_2_OPTIONS: PhotoPositionOption[] = [
  { id: 'middle-left', label: '左側', col: 0, row: 0 },
  { id: 'middle-right', label: '右側', col: 1, row: 0 }
]

const VERTICAL_2_OPTIONS: PhotoPositionOption[] = [
  { id: 'top-center', label: '上方', col: 0, row: 0 },
  { id: 'bottom-center', label: '下方', col: 0, row: 1 }
]

const HORIZONTAL_3_OPTIONS: PhotoPositionOption[] = [
  { id: 'quarter-1', label: '1/4 線（左）', col: 0, row: 0 },
  { id: 'quarter-2', label: '2/4 中線', col: 1, row: 0 },
  { id: 'quarter-3', label: '3/4 線（右）', col: 2, row: 0 }
]

const VERTICAL_3_OPTIONS: PhotoPositionOption[] = [
  { id: 'quarter-1', label: '1/4 線（上）', col: 0, row: 0 },
  { id: 'quarter-2', label: '2/4 中線', col: 0, row: 1 },
  { id: 'quarter-3', label: '3/4 線（下）', col: 0, row: 2 }
]

export function getPhotoPositionPresetLayout(
  aspectKey: AspectKey,
  size: PhotoCardSize
): PhotoPositionPresetLayout {
  if (aspectKey === '1:1') {
    if (size === 'S') return { mode: 'grid-3x3', options: GRID_3X3_OPTIONS }
    if (size === 'M') return { mode: 'corners-2x2', options: CORNERS_2X2_OPTIONS }
    return { mode: 'horizontal-2', options: HORIZONTAL_2_OPTIONS }
  }

  if (aspectKey === '4:3') {
    if (size === 'S') return { mode: 'grid-3x3', options: GRID_3X3_OPTIONS }
    if (size === 'M') return { mode: 'corners-2x2', options: CORNERS_2X2_OPTIONS }
    return { mode: 'horizontal-2', options: HORIZONTAL_2_OPTIONS }
  }

  if (aspectKey === '3:4') {
    if (size === 'S') return { mode: 'grid-3x3', options: GRID_3X3_OPTIONS }
    if (size === 'M') return { mode: 'corners-2x2', options: CORNERS_2X2_OPTIONS }
    return { mode: 'vertical-2', options: VERTICAL_2_OPTIONS }
  }

  if (aspectKey === '16:9') {
    if (size === 'S') return { mode: 'horizontal-3', options: HORIZONTAL_3_OPTIONS }
    return { mode: 'horizontal-2', options: HORIZONTAL_2_OPTIONS }
  }

  // 9:16
  if (size === 'S') return { mode: 'vertical-3', options: VERTICAL_3_OPTIONS }
  return { mode: 'vertical-2', options: VERTICAL_2_OPTIONS }
}

function positionBias(pos: PhotoCardPosition): { x: number; y: number } {
  switch (pos) {
    case 'top-left':
      return { x: 0, y: 0 }
    case 'top-center':
      return { x: 0.5, y: 0 }
    case 'top-right':
      return { x: 1, y: 0 }
    case 'middle-left':
      return { x: 0, y: 0.5 }
    case 'center':
    case 'quarter-2':
      return { x: 0.5, y: 0.5 }
    case 'middle-right':
      return { x: 1, y: 0.5 }
    case 'bottom-left':
      return { x: 0, y: 1 }
    case 'bottom-center':
      return { x: 0.5, y: 1 }
    case 'bottom-right':
      return { x: 1, y: 1 }
    case 'quarter-1':
      return { x: 0.25, y: 0.25 }
    case 'quarter-3':
      return { x: 0.75, y: 0.75 }
  }
}

export function resolveValidPhotoPosition(
  aspectKey: AspectKey,
  size: PhotoCardSize,
  preferred: PhotoCardPosition
): PhotoCardPosition {
  const layout = getPhotoPositionPresetLayout(aspectKey, size)
  if (layout.options.some((o) => o.id === preferred)) {
    return preferred
  }

  // Semantic mapping across preset modes
  if (layout.mode === 'horizontal-3') {
    if (preferred === 'top-left' || preferred === 'middle-left' || preferred === 'bottom-left' || preferred === 'quarter-1') {
      return 'quarter-1'
    }
    if (preferred === 'top-center' || preferred === 'center' || preferred === 'bottom-center' || preferred === 'quarter-2') {
      return 'quarter-2'
    }
    return 'quarter-3'
  }

  if (layout.mode === 'vertical-3') {
    if (preferred === 'top-left' || preferred === 'top-center' || preferred === 'top-right' || preferred === 'quarter-1') {
      return 'quarter-1'
    }
    if (preferred === 'middle-left' || preferred === 'center' || preferred === 'middle-right' || preferred === 'quarter-2') {
      return 'quarter-2'
    }
    return 'quarter-3'
  }

  if (layout.mode === 'horizontal-2') {
    if (preferred === 'top-left' || preferred === 'middle-left' || preferred === 'bottom-left' || preferred === 'quarter-1') {
      return 'middle-left'
    }
    return 'middle-right'
  }

  if (layout.mode === 'vertical-2') {
    if (preferred === 'top-left' || preferred === 'top-center' || preferred === 'top-right' || preferred === 'quarter-1') {
      return 'top-center'
    }
    return 'bottom-center'
  }

  // Nearest Euclidean fallback for grid-3x3 and corners-2x2
  const prefBias = positionBias(preferred)
  let best = layout.options[layout.options.length - 1].id
  let bestDist = Infinity
  for (const opt of layout.options) {
    const b = positionBias(opt.id)
    const dist = (b.x - prefBias.x) ** 2 + (b.y - prefBias.y) ** 2
    if (dist < bestDist) {
      bestDist = dist
      best = opt.id
    }
  }
  return best
}

export function computeSafeMarginPx(viewport: ViewportSize): number {
  const minSide = Math.min(Math.max(1, viewport.width), Math.max(1, viewport.height))
  return Math.max(4, Math.round(minSide * 0.035))
}

export function computePhotoEdgeMargins(viewport: ViewportSize): { x: number; y: number } {
  return {
    x: Math.max(4, Math.round(Math.max(1, viewport.width) * PHOTO_EDGE_MARGIN_RATIO)),
    y: Math.max(4, Math.round(Math.max(1, viewport.height) * PHOTO_EDGE_MARGIN_RATIO))
  }
}

export interface ComputedPhotoCardLayout {
  rect: LayoutRect
  imageHeight: number
  captionHeight: number
  paddingPx: number
  resolvedPosition: PhotoCardPosition
  margin: number
  marginX: number
  marginY: number
}

export function computePhotoCardRect(
  viewport: ViewportSize,
  aspectKey: AspectKey,
  size: PhotoCardSize,
  position: PhotoCardPosition,
  photoAspect: number = 4 / 3,
  fontSize: OverlayFontSize = 'M'
): ComputedPhotoCardLayout {
  const W = Math.max(64, viewport.width)
  const H = Math.max(64, viewport.height)
  const edgeMargins = computePhotoEdgeMargins({ width: W, height: H })
  const marginX = edgeMargins.x
  const marginY = edgeMargins.y
  const resolvedPosition = resolveValidPhotoPosition(aspectKey, size, position)

  const longSide = Math.max(W, H)
  const ratio = PHOTO_SIZE_LONG_SIDE_RATIO[size]
  const fontScale = OVERLAY_FONT_SIZE_SCALE[fontSize]
  const scaleBase = computeViewportScaleBase({ width: W, height: H })
  const cardPadding = Math.max(2, Math.round(Math.min(W, H) * 0.012))
  const captionHeight = Math.round(Math.max(14, scaleBase * 0.056) * fontScale)
  const chromeH = cardPadding * 2 + captionHeight
  const chromeW = cardPadding * 2

  const safePhotoAspect = clamp(
    Number.isFinite(photoAspect) && photoAspect > 0 ? photoAspect : 4 / 3,
    0.65,
    1.85
  )
  const targetSpan = Math.round(longSide * ratio)

  const maxCardW = Math.max(60, W - marginX * 2)
  const maxCardH = Math.max(60, H - marginY * 2)

  let width: number
  let imageHeight: number
  let height: number

  if (H > W) {
    // Portrait frames: scale card cleanly toward 40% / 50% / 60% of the long side (H),
    // keeping S < M < L distinct while respecting the 10% margin on all 4 edges.
    const portraitWidthRatio = size === 'S' ? 0.62 : size === 'M' ? 0.71 : 0.8
    const targetW = Math.min(maxCardW, Math.round(W * portraitWidthRatio))
    const targetH = Math.min(maxCardH, targetSpan)
    const desiredImgW = Math.max(40, targetW - chromeW)
    const aspectImgH = Math.round(desiredImgW / safePhotoAspect)

    width = targetW
    imageHeight = clamp(aspectImgH, 32, Math.max(32, targetH - chromeH))
    height = imageHeight + chromeH
  } else {
    // Landscape / square frames: width aims for 40% / 50% / 60% of the long side (W).
    const shortSideMaxRatio = size === 'L' ? 0.65 : size === 'M' ? 0.58 : 0.48
    const effectiveMaxH = Math.min(maxCardH, Math.round(H * shortSideMaxRatio))
    const effectiveMaxW = Math.min(maxCardW, Math.round(W * 0.66))

    width = Math.min(targetSpan, effectiveMaxW)
    let imageWidth = Math.max(40, width - chromeW)
    imageHeight = Math.round(imageWidth / safePhotoAspect)
    height = imageHeight + chromeH

    if (height > effectiveMaxH) {
      height = effectiveMaxH
      imageHeight = Math.max(32, height - chromeH)
      imageWidth = Math.round(imageHeight * safePhotoAspect)
      width = Math.min(effectiveMaxW, imageWidth + chromeW)
      imageHeight = Math.max(
        32,
        Math.min(effectiveMaxH - chromeH, Math.round((width - chromeW) / safePhotoAspect))
      )
      height = imageHeight + chromeH
    }
  }

  const maxLeft = Math.max(marginX, W - marginX - width)
  const maxTop = Math.max(marginY, H - marginY - height)
  const centerX = (W - width) / 2
  const centerY = (H - height) / 2

  let x = centerX
  let y = centerY

  const layout = getPhotoPositionPresetLayout(aspectKey, size)

  if (layout.mode === 'horizontal-3') {
    const frac =
      resolvedPosition === 'quarter-1' ? 0.25 : resolvedPosition === 'quarter-2' ? 0.5 : 0.75
    x = W * frac - width / 2
    y = centerY
  } else if (layout.mode === 'vertical-3') {
    const frac =
      resolvedPosition === 'quarter-1' ? 0.25 : resolvedPosition === 'quarter-2' ? 0.5 : 0.75
    x = centerX
    y = H * frac - height / 2
  } else {
    switch (resolvedPosition) {
      case 'top-left':
        x = marginX
        y = marginY
        break
      case 'top-center':
        x = centerX
        y = marginY
        break
      case 'top-right':
        x = maxLeft
        y = marginY
        break
      case 'middle-left':
        x = marginX
        y = centerY
        break
      case 'center':
        x = centerX
        y = centerY
        break
      case 'middle-right':
        x = maxLeft
        y = centerY
        break
      case 'bottom-left':
        x = marginX
        y = maxTop
        break
      case 'bottom-center':
        x = centerX
        y = maxTop
        break
      case 'bottom-right':
        x = maxLeft
        y = maxTop
        break
      default:
        x = centerX
        y = centerY
        break
    }
  }

  return {
    rect: {
      x: Math.round(clamp(x, marginX, maxLeft)),
      y: Math.round(clamp(y, marginY, maxTop)),
      width: Math.round(width),
      height: Math.round(height)
    },
    imageHeight: Math.round(imageHeight),
    captionHeight,
    paddingPx: cardPadding,
    resolvedPosition,
    margin: Math.min(marginX, marginY),
    marginX,
    marginY
  }
}

function rectsIntersect(a: LayoutRect, b: LayoutRect, gap: number = 0): boolean {
  return !(
    a.x + a.width + gap <= b.x ||
    b.x + b.width + gap <= a.x ||
    a.y + a.height + gap <= b.y ||
    b.y + b.height + gap <= a.y
  )
}

function intersectionArea(a: LayoutRect, b: LayoutRect): number {
  const ox = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
  const oy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
  return ox * oy
}

export function computeHudScale(
  viewport: ViewportSize,
  fontSize: OverlayFontSize = 'M'
): number {
  const scaleBase = computeViewportScaleBase(viewport)
  const baseScale = Math.max(0.25, scaleBase / 860)
  return baseScale * OVERLAY_FONT_SIZE_SCALE[fontSize]
}

export function estimateHudRect(
  viewport: ViewportSize,
  corner: HudCorner,
  fontSize: OverlayFontSize = 'M'
): LayoutRect {
  const W = Math.max(64, viewport.width)
  const H = Math.max(64, viewport.height)
  const margin = computeSafeMarginPx({ width: W, height: H })
  const scale = computeHudScale({ width: W, height: H }, fontSize)
  const width = Math.min(Math.max(80, W - margin * 2), Math.round(340 * scale))
  const height = Math.round(84 * scale)

  const x = corner.endsWith('right') ? Math.max(margin, W - margin - width) : margin
  const y = corner.startsWith('bottom') ? Math.max(margin, H - margin - height) : margin
  return { x, y, width, height }
}

const HUD_CORNER_PRIORITY: HudCorner[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right']

/**
 * Picks the first HUD corner that does not overlap the photo card (defaulting to top-left).
 */
export function resolveHudCorner(
  viewport: ViewportSize,
  photoRect: LayoutRect,
  fontSize: OverlayFontSize = 'M'
): HudCorner {
  const gap = Math.max(10, Math.round(Math.min(viewport.width, viewport.height) * 0.02))
  for (const corner of HUD_CORNER_PRIORITY) {
    const hudRect = estimateHudRect(viewport, corner, fontSize)
    if (!rectsIntersect(hudRect, photoRect, gap)) {
      return corner
    }
  }

  // Fallback: minimal overlap area, tie-broken by maximum center distance
  let bestCorner: HudCorner = 'top-left'
  let bestArea = Infinity
  let bestDist = -1
  const pCx = photoRect.x + photoRect.width / 2
  const pCy = photoRect.y + photoRect.height / 2

  for (const corner of HUD_CORNER_PRIORITY) {
    const hudRect = estimateHudRect(viewport, corner, fontSize)
    const area = intersectionArea(hudRect, photoRect)
    const hCx = hudRect.x + hudRect.width / 2
    const hCy = hudRect.y + hudRect.height / 2
    const dist = Math.hypot(hCx - pCx, hCy - pCy)
    if (area < bestArea || (area === bestArea && dist > bestDist)) {
      bestArea = area
      bestDist = dist
      bestCorner = corner
    }
  }

  return bestCorner
}

/**
 * Converts a desired focal screen point (tx, ty) into non-negative MapLibre CameraPadding
 * so the map's center coordinate renders in the unobstructed area away from the photo card & HUD.
 */
export function computeCameraAvoidancePadding(
  viewport: ViewportSize,
  photoRect: LayoutRect,
  hudCorner: HudCorner,
  showHud: boolean,
  fontSize: OverlayFontSize = 'M'
): CameraPadding {
  const W = Math.max(64, viewport.width)
  const H = Math.max(64, viewport.height)
  const padGap = Math.max(14, Math.round(Math.min(W, H) * 0.025))

  const leftStrip = photoRect.x
  const rightStrip = Math.max(0, W - (photoRect.x + photoRect.width))
  const topStrip = photoRect.y
  const bottomStrip = Math.max(0, H - (photoRect.y + photoRect.height))

  const maxHShift = Math.round(W * 0.34)
  const maxVShift = Math.round(H * 0.34)

  // Candidate open centers (left, right, top, bottom strips of the photoRect)
  const candidates: Array<{ x: number; y: number; score: number }> = [
    {
      x: leftStrip / 2,
      y: H / 2,
      score: leftStrip * H
    },
    {
      x: photoRect.x + photoRect.width + rightStrip / 2,
      y: H / 2,
      score: rightStrip * H
    },
    {
      x: W / 2,
      y: topStrip / 2,
      score: topStrip * W
    },
    {
      x: W / 2,
      y: photoRect.y + photoRect.height + bottomStrip / 2,
      score: bottomStrip * W
    }
  ]

  // Keep only candidates strictly outside photoRect (with clearance when possible)
  const outside = candidates.filter(
    (c) =>
      c.x < photoRect.x - padGap ||
      c.x > photoRect.x + photoRect.width + padGap ||
      c.y < photoRect.y - padGap ||
      c.y > photoRect.y + photoRect.height + padGap
  )

  const pool =
    outside.length > 0
      ? outside
      : candidates.filter(
          (c) =>
            c.x < photoRect.x ||
            c.x > photoRect.x + photoRect.width ||
            c.y < photoRect.y ||
            c.y > photoRect.y + photoRect.height
        )

  // Pick the largest unobstructed strip
  let chosen = (pool.length > 0 ? pool : candidates).reduce((best, cur) =>
    cur.score > best.score ? cur : best
  )

  let targetX = chosen.x
  let targetY = chosen.y

  // If the target focal point lands inside the HUD box, nudge it vertically toward the open half
  if (showHud) {
    const hudRect = estimateHudRect(viewport, hudCorner, fontSize)
    const hudClear = 16
    const inHudX = targetX >= hudRect.x - hudClear && targetX <= hudRect.x + hudRect.width + hudClear
    const inHudY = targetY >= hudRect.y - hudClear && targetY <= hudRect.y + hudRect.height + hudClear
    if (inHudX && inHudY) {
      if (hudCorner.startsWith('top')) {
        targetY = Math.min(H - padGap, Math.max(targetY, hudRect.y + hudRect.height + Math.round(H * 0.14)))
      } else {
        targetY = Math.max(padGap, Math.min(targetY, hudRect.y - Math.round(H * 0.14)))
      }
      // If nudging pushed us into photoRect, keep the original unobstructed coordinate
      const insidePhoto =
        targetX >= photoRect.x &&
        targetX <= photoRect.x + photoRect.width &&
        targetY >= photoRect.y &&
        targetY <= photoRect.y + photoRect.height
      if (insidePhoto) {
        targetX = chosen.x
        targetY = chosen.y
      }
    }
  }

  // Convert desired screen focal point (targetX, targetY) into MapLibre padding:
  // MapLibre places center at ((W + left - right) / 2, (H + top - bottom) / 2)
  const dx = clamp(targetX - W / 2, -maxHShift, maxHShift)
  const dy = clamp(targetY - H / 2, -maxVShift, maxVShift)

  // Make sure clamping didn't accidentally re-enter photoRect
  let finalX = W / 2 + dx
  let finalY = H / 2 + dy
  let finalDx = dx
  let finalDy = dy

  if (
    finalX >= photoRect.x &&
    finalX <= photoRect.x + photoRect.width &&
    finalY >= photoRect.y &&
    finalY <= photoRect.y + photoRect.height
  ) {
    finalDx = clamp(targetX - W / 2, -Math.round(W * 0.44), Math.round(W * 0.44))
    finalDy = clamp(targetY - H / 2, -Math.round(H * 0.44), Math.round(H * 0.44))
  }

  return {
    left: finalDx > 0 ? Math.round(finalDx * 2) : 0,
    right: finalDx < 0 ? Math.round(-finalDx * 2) : 0,
    top: finalDy > 0 ? Math.round(finalDy * 2) : 0,
    bottom: finalDy < 0 ? Math.round(-finalDy * 2) : 0
  }
}

export function interpolateCameraPadding(
  a: CameraPadding,
  b: CameraPadding,
  t: number
): CameraPadding {
  const u = clamp(t, 0, 1)
  return {
    top: Math.round(a.top + (b.top - a.top) * u),
    right: Math.round(a.right + (b.right - a.right) * u),
    bottom: Math.round(a.bottom + (b.bottom - a.bottom) * u),
    left: Math.round(a.left + (b.left - a.left) * u)
  }
}
