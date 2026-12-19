import { describe, expect, it } from 'vitest'
import { RESOLUTION_MATRIX } from '../constants/resolutions'
import type { AspectKey, ResolutionPreset } from '../types/export'
import type { OverlayFontSize, PhotoCardSize } from '../types/project'
import {
  OVERLAY_FONT_SIZE_SCALE,
  computeCameraAvoidancePadding,
  computeHudScale,
  computePhotoCardRect,
  computePhotoEdgeMargins,
  computePhotoOverlayScale,
  estimateHudRect,
  getPhotoPositionPresetLayout,
  resolveHudCorner
} from './canvasLayout'

const ASPECT_KEYS: AspectKey[] = ['1:1', '4:3', '3:4', '16:9', '9:16']
const RESOLUTION_PRESETS: ResolutionPreset[] = ['1080p', '1440p', '2160p']
const SIZES: PhotoCardSize[] = ['S', 'M', 'L']
const FONT_SIZES: OverlayFontSize[] = ['S', 'M', 'L']

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  )
}

describe('canvasLayout', () => {
  it('returns exact preset option counts for all aspect ratios and sizes', () => {
    expect(getPhotoPositionPresetLayout('1:1', 'S').options).toHaveLength(9)
    expect(getPhotoPositionPresetLayout('1:1', 'M').options).toHaveLength(4)
    expect(getPhotoPositionPresetLayout('1:1', 'L').options).toHaveLength(2)

    expect(getPhotoPositionPresetLayout('4:3', 'S').options).toHaveLength(9)
    expect(getPhotoPositionPresetLayout('4:3', 'M').options).toHaveLength(4)
    expect(getPhotoPositionPresetLayout('4:3', 'L').mode).toBe('horizontal-2')

    expect(getPhotoPositionPresetLayout('3:4', 'S').options).toHaveLength(9)
    expect(getPhotoPositionPresetLayout('3:4', 'M').options).toHaveLength(4)
    expect(getPhotoPositionPresetLayout('3:4', 'L').mode).toBe('vertical-2')

    expect(getPhotoPositionPresetLayout('16:9', 'S').mode).toBe('horizontal-3')
    expect(getPhotoPositionPresetLayout('16:9', 'M').mode).toBe('horizontal-2')
    expect(getPhotoPositionPresetLayout('16:9', 'L').mode).toBe('horizontal-2')

    expect(getPhotoPositionPresetLayout('9:16', 'S').mode).toBe('vertical-3')
    expect(getPhotoPositionPresetLayout('9:16', 'M').mode).toBe('vertical-2')
    expect(getPhotoPositionPresetLayout('9:16', 'L').mode).toBe('vertical-2')
  })

  it('keeps photo card strictly inside 10% edge margins and scales S < M < L across all 5 ratios and 1080p/1440p/4K', () => {
    for (const presetRes of RESOLUTION_PRESETS) {
      for (const aspectKey of ASPECT_KEYS) {
        const vp = RESOLUTION_MATRIX[presetRes][aspectKey]
        const expectedMargins = computePhotoEdgeMargins(vp)
        expect(expectedMargins.x).toBe(Math.round(vp.width * 0.1))
        expect(expectedMargins.y).toBe(Math.round(vp.height * 0.1))

        const widths: number[] = []

        for (const size of SIZES) {
          const preset = getPhotoPositionPresetLayout(aspectKey, size)
          let sizeWidth = 0
          for (const opt of preset.options) {
            for (const fontSize of FONT_SIZES) {
              const layout = computePhotoCardRect(vp, aspectKey, size, opt.id, 4 / 3, fontSize)
              sizeWidth = layout.rect.width

              expect(layout.rect.x).toBeGreaterThanOrEqual(expectedMargins.x)
              expect(layout.rect.y).toBeGreaterThanOrEqual(expectedMargins.y)
              expect(layout.rect.x + layout.rect.width).toBeLessThanOrEqual(
                vp.width - expectedMargins.x
              )
              expect(layout.rect.y + layout.rect.height).toBeLessThanOrEqual(
                vp.height - expectedMargins.y
              )
            }
          }
          widths.push(sizeWidth)
        }

        // Strictly increasing card widths across S < M < L even on portrait frames
        expect(widths[0]).toBeLessThan(widths[1])
        expect(widths[1]).toBeLessThan(widths[2])
      }
    }
  })

  it('avoids overlapping the HUD corner and places focal point outside photoRect for all font sizes and 1080p/1440p/4K', () => {
    for (const presetRes of RESOLUTION_PRESETS) {
      for (const aspectKey of ASPECT_KEYS) {
        const vp = RESOLUTION_MATRIX[presetRes][aspectKey]
        for (const size of SIZES) {
          const preset = getPhotoPositionPresetLayout(aspectKey, size)
          for (const opt of preset.options) {
            for (const fontSize of FONT_SIZES) {
              const layout = computePhotoCardRect(vp, aspectKey, size, opt.id, 4 / 3, fontSize)
              const hudCorner = resolveHudCorner(vp, layout.rect, fontSize)
              const hudRect = estimateHudRect(vp, hudCorner, fontSize)
              expect(rectsOverlap(hudRect, layout.rect)).toBe(false)

              const pad = computeCameraAvoidancePadding(vp, layout.rect, hudCorner, true, fontSize)
              expect(pad.top).toBeGreaterThanOrEqual(0)
              expect(pad.right).toBeGreaterThanOrEqual(0)
              expect(pad.bottom).toBeGreaterThanOrEqual(0)
              expect(pad.left).toBeGreaterThanOrEqual(0)

              // MapLibre center screen coordinate when padding is applied:
              const focalX = (vp.width + pad.left - pad.right) / 2
              const focalY = (vp.height + pad.top - pad.bottom) / 2
              const insidePhoto =
                focalX >= layout.rect.x &&
                focalX <= layout.rect.x + layout.rect.width &&
                focalY >= layout.rect.y &&
                focalY <= layout.rect.y + layout.rect.height
              expect(insidePhoto).toBe(false)
            }
          }
        }
      }
    }
  })

  it('keeps rotated diary Polaroid card bounding box safe from HUD overlap across all 5 ratios and 1080p/1440p/4K', () => {
    const maxTiltRad = (3.5 * Math.PI) / 180
    const cos = Math.cos(maxTiltRad)
    const sin = Math.sin(maxTiltRad)

    for (const presetRes of RESOLUTION_PRESETS) {
      for (const aspectKey of ASPECT_KEYS) {
        const vp = RESOLUTION_MATRIX[presetRes][aspectKey]
        for (const size of SIZES) {
          const preset = getPhotoPositionPresetLayout(aspectKey, size)
          for (const opt of preset.options) {
            for (const fontSize of FONT_SIZES) {
              const layout = computePhotoCardRect(vp, aspectKey, size, opt.id, 4 / 3, fontSize)
              const hudCorner = resolveHudCorner(vp, layout.rect, fontSize)
              const hudRect = estimateHudRect(vp, hudCorner, fontSize)

              // Rotated card center & expanded axis-aligned bounding box
              const cx = layout.rect.x + layout.rect.width / 2
              const cy = layout.rect.y + layout.rect.height / 2
              const rotW = layout.rect.width * cos + layout.rect.height * sin
              const rotH = layout.rect.width * sin + layout.rect.height * cos
              const rotRect = {
                x: cx - rotW / 2,
                y: cy - rotH / 2,
                width: rotW,
                height: rotH
              }

              // Card strictly stays inside safe viewport frame even when tilted
              expect(rotRect.x).toBeGreaterThanOrEqual(0)
              expect(rotRect.y).toBeGreaterThanOrEqual(0)
              expect(rotRect.x + rotRect.width).toBeLessThanOrEqual(vp.width)
              expect(rotRect.y + rotRect.height).toBeLessThanOrEqual(vp.height)
              // Does not intersect HUD corner rect
              expect(rectsOverlap(hudRect, layout.rect)).toBe(false)
            }
          }
        }
      }
    }
  })

  it('keeps photo caption overlay and HUD proportions strictly scale-invariant across preview and export sizes', () => {
    const viewports = [
      { width: 640, height: 360 },
      { width: 960, height: 540 },
      { width: 1280, height: 720 },
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
      { width: 3840, height: 2160 }
    ]

    const scalePerPx = viewports.map((vp) => computePhotoOverlayScale(vp) / vp.height)
    const refScalePerPx = scalePerPx[0]
    for (const r of scalePerPx) {
      expect(r).toBeCloseTo(refScalePerPx, 5)
    }

    for (const vp of viewports) {
      const layout = computePhotoCardRect(vp, '16:9', 'M', 'middle-right', 4 / 3, 'M')
      const hudCorner = resolveHudCorner(vp, layout.rect, 'M')
      const hudRect = estimateHudRect(vp, hudCorner, 'M')

      expect(layout.captionHeight / vp.height).toBeCloseTo(
        0.056 * OVERLAY_FONT_SIZE_SCALE['M'],
        2
      )
      expect(layout.paddingPx / vp.height).toBeCloseTo(0.012, 2)
      expect(hudRect.width / vp.height).toBeCloseTo(
        (340 / 860) * OVERLAY_FONT_SIZE_SCALE['M'],
        2
      )
      expect(hudRect.height / vp.height).toBeCloseTo(
        (84 / 860) * OVERLAY_FONT_SIZE_SCALE['M'],
        2
      )
      expect(rectsOverlap(hudRect, layout.rect)).toBe(false)
    }
  })

  it('balances 1:1 text scale to 0.75x of 16:9 while keeping 1:1 strictly scale-invariant', () => {
    const vp16x9 = RESOLUTION_MATRIX['1080p']['16:9']
    const vp1x1 = RESOLUTION_MATRIX['1080p']['1:1']

    expect(computePhotoOverlayScale(vp1x1) / computePhotoOverlayScale(vp16x9)).toBeCloseTo(0.75, 4)
    expect(computeHudScale(vp1x1, 'M') / computeHudScale(vp16x9, 'M')).toBeCloseTo(0.75, 4)

    const squareSizes = [
      { width: 500, height: 500 },
      { width: 1080, height: 1080 },
      { width: 2160, height: 2160 }
    ]
    const squareRatios = squareSizes.map((vp) => computePhotoOverlayScale(vp) / vp.width)
    for (const r of squareRatios) {
      expect(r).toBeCloseTo(squareRatios[0], 5)
    }
  })
})
