import type { AspectKey, ResolutionPreset, ResolutionSpec } from '../types/export'
import type { AspectRatio, Orientation } from '../types/project'

export const RESOLUTION_MATRIX: Record<ResolutionPreset, Record<AspectKey, ResolutionSpec>> = {
  '1080p': {
    '16:9': { width: 1920, height: 1080, label: '1920×1080' },
    '9:16': { width: 1080, height: 1920, label: '1080×1920' },
    '4:3': { width: 1440, height: 1080, label: '1440×1080' },
    '3:4': { width: 1080, height: 1440, label: '1080×1440' },
    '1:1': { width: 1080, height: 1080, label: '1080×1080' }
  },
  '1440p': {
    '16:9': { width: 2560, height: 1440, label: '2560×1440' },
    '9:16': { width: 1440, height: 2560, label: '1440×2560' },
    '4:3': { width: 1920, height: 1440, label: '1920×1440' },
    '3:4': { width: 1440, height: 1920, label: '1440×1920' },
    '1:1': { width: 1440, height: 1440, label: '1440×1440' }
  },
  '2160p': {
    '16:9': { width: 3840, height: 2160, label: '3840×2160' },
    '9:16': { width: 2160, height: 3840, label: '2160×3840' },
    '4:3': { width: 2880, height: 2160, label: '2880×2160' },
    '3:4': { width: 2160, height: 2880, label: '2160×2880' },
    '1:1': { width: 2160, height: 2160, label: '2160×2160' }
  }
}

export function getAspectKey(aspectRatio: AspectRatio, orientation: Orientation): AspectKey {
  if (aspectRatio === '1:1') {
    return '1:1'
  }
  if (aspectRatio === '16:9') {
    return orientation === 'landscape' ? '16:9' : '9:16'
  }
  return orientation === 'landscape' ? '4:3' : '3:4'
}

export function getAspectRatioValue(aspectKey: AspectKey): number {
  switch (aspectKey) {
    case '16:9':
      return 16 / 9
    case '9:16':
      return 9 / 16
    case '4:3':
      return 4 / 3
    case '3:4':
      return 3 / 4
    case '1:1':
      return 1
  }
}

function toEvenInt(value: number): number {
  const floored = Math.floor(value)
  return floored % 2 === 0 ? floored : Math.max(0, floored - 1)
}

/**
 * Computes the largest rectangle matching `aspectKey` inside the container
 * after applying `paddingPx` on all sides, snapped to even integer pixels
 * so viewport sizing matches yuv420p export parity.
 */
export function computeSafeFrameSize(
  containerWidth: number,
  containerHeight: number,
  aspectKey: AspectKey,
  paddingPx = 40
): { width: number; height: number } {
  const availW = Math.max(0, containerWidth - paddingPx * 2)
  const availH = Math.max(0, containerHeight - paddingPx * 2)
  if (availW < 2 || availH < 2) {
    return { width: 0, height: 0 }
  }

  const ratio = getAspectRatioValue(aspectKey)
  let width: number
  let height: number

  if (availW / availH >= ratio) {
    height = toEvenInt(availH)
    width = toEvenInt(height * ratio)
    if (width > availW) {
      width = toEvenInt(availW)
      height = toEvenInt(width / ratio)
    }
  } else {
    width = toEvenInt(availW)
    height = toEvenInt(width / ratio)
    if (height > availH) {
      height = toEvenInt(availH)
      width = toEvenInt(height * ratio)
    }
  }

  return { width, height }
}
