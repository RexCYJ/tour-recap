import { describe, expect, it } from 'vitest'
import {
  RESOLUTION_MATRIX,
  computeSafeFrameSize,
  getAspectKey,
  getAspectRatioValue
} from './resolutions'
import type { AspectKey, ResolutionPreset } from '../types/export'

describe('RESOLUTION_MATRIX', () => {
  const presets: ResolutionPreset[] = ['1080p', '1440p', '2160p']
  const aspectKeys: AspectKey[] = ['16:9', '9:16', '4:3', '3:4', '1:1']

  it('contains all 15 presets with strictly even positive dimensions', () => {
    for (const preset of presets) {
      for (const key of aspectKeys) {
        const spec = RESOLUTION_MATRIX[preset][key]
        expect(spec.width).toBeGreaterThan(0)
        expect(spec.height).toBeGreaterThan(0)
        expect(spec.width % 2).toBe(0)
        expect(spec.height % 2).toBe(0)
        expect(spec.label).toBe(`${spec.width}×${spec.height}`)
      }
    }
  })

  it('matches exact SPEC §7.1 dimensions', () => {
    expect(RESOLUTION_MATRIX['1080p']['16:9']).toMatchObject({ width: 1920, height: 1080 })
    expect(RESOLUTION_MATRIX['1080p']['9:16']).toMatchObject({ width: 1080, height: 1920 })
    expect(RESOLUTION_MATRIX['1080p']['4:3']).toMatchObject({ width: 1440, height: 1080 })
    expect(RESOLUTION_MATRIX['1080p']['3:4']).toMatchObject({ width: 1080, height: 1440 })
    expect(RESOLUTION_MATRIX['1080p']['1:1']).toMatchObject({ width: 1080, height: 1080 })

    expect(RESOLUTION_MATRIX['1440p']['16:9']).toMatchObject({ width: 2560, height: 1440 })
    expect(RESOLUTION_MATRIX['1440p']['9:16']).toMatchObject({ width: 1440, height: 2560 })
    expect(RESOLUTION_MATRIX['1440p']['4:3']).toMatchObject({ width: 1920, height: 1440 })
    expect(RESOLUTION_MATRIX['1440p']['3:4']).toMatchObject({ width: 1440, height: 1920 })
    expect(RESOLUTION_MATRIX['1440p']['1:1']).toMatchObject({ width: 1440, height: 1440 })

    expect(RESOLUTION_MATRIX['2160p']['16:9']).toMatchObject({ width: 3840, height: 2160 })
    expect(RESOLUTION_MATRIX['2160p']['9:16']).toMatchObject({ width: 2160, height: 3840 })
    expect(RESOLUTION_MATRIX['2160p']['4:3']).toMatchObject({ width: 2880, height: 2160 })
    expect(RESOLUTION_MATRIX['2160p']['3:4']).toMatchObject({ width: 2160, height: 2880 })
    expect(RESOLUTION_MATRIX['2160p']['1:1']).toMatchObject({ width: 2160, height: 2160 })
  })
})

describe('getAspectKey', () => {
  it('maps 1:1 to 1:1 regardless of orientation', () => {
    expect(getAspectKey('1:1', 'landscape')).toBe('1:1')
    expect(getAspectKey('1:1', 'portrait')).toBe('1:1')
  })

  it('maps 16:9 and 4:3 according to landscape/portrait', () => {
    expect(getAspectKey('16:9', 'landscape')).toBe('16:9')
    expect(getAspectKey('16:9', 'portrait')).toBe('9:16')
    expect(getAspectKey('4:3', 'landscape')).toBe('4:3')
    expect(getAspectKey('4:3', 'portrait')).toBe('3:4')
  })
})

describe('computeSafeFrameSize', () => {
  const keys: AspectKey[] = ['16:9', '9:16', '4:3', '3:4', '1:1']

  it('fits within container bounds with even dimensions and accurate ratio', () => {
    const containers = [
      { w: 1200, h: 800 },
      { w: 600, h: 900 },
      { w: 1000, h: 1000 }
    ]
    for (const c of containers) {
      for (const key of keys) {
        const size = computeSafeFrameSize(c.w, c.h, key, 40)
        expect(size.width).toBeGreaterThan(0)
        expect(size.height).toBeGreaterThan(0)
        expect(size.width).toBeLessThanOrEqual(c.w - 80)
        expect(size.height).toBeLessThanOrEqual(c.h - 80)
        expect(size.width % 2).toBe(0)
        expect(size.height % 2).toBe(0)

        const expectedRatio = getAspectRatioValue(key)
        const actualRatio = size.width / size.height
        expect(Math.abs(actualRatio - expectedRatio)).toBeLessThan(0.02)
      }
    }
  })

  it('returns zero size when container is too small for padding', () => {
    expect(computeSafeFrameSize(60, 60, '16:9', 40)).toEqual({ width: 0, height: 0 })
  })
})
