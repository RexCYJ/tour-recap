import { describe, expect, it } from 'vitest'
import {
  computeForwardBearing,
  computeGreatCircleDistanceKm,
  deterministicHash01,
  easeInOutCubic,
  mercatorY,
  shortestDeltaLngDeg,
  slerpPathToProgress,
  slerpPoint
} from './sphericalMath'

const TAIPEI = { lat: 25.033, lng: 121.5654 }
const TOKYO = { lat: 35.6812, lng: 139.7671 }
const VANCOUVER = { lat: 49.2827, lng: -123.1207 }

describe('sphericalMath', () => {
  it('evaluates easeInOutCubic cleanly at boundaries and symmetric points', () => {
    expect(easeInOutCubic(-0.5)).toBe(0)
    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(0.25)).toBeCloseTo(0.0625, 6)
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 6)
    expect(easeInOutCubic(0.75)).toBeCloseTo(0.9375, 6)
    expect(easeInOutCubic(1)).toBe(1)
    expect(easeInOutCubic(1.5)).toBe(1)
  })

  it('handles coincident and antipodal points in slerpPoint without NaN', () => {
    const same = slerpPoint(TAIPEI, TAIPEI, 0.42)
    expect(same.lat).toBeCloseTo(TAIPEI.lat, 6)
    expect(same.lng).toBeCloseTo(TAIPEI.lng, 6)

    const antipodalA = { lat: 0, lng: 0 }
    const antipodalB = { lat: 0, lng: 180 }
    const mid = slerpPoint(antipodalA, antipodalB, 0.5)
    expect(Number.isFinite(mid.lat)).toBe(true)
    expect(Number.isFinite(mid.lng)).toBe(true)
  })

  it('interpolates Tokyo to Vancouver across the antimeridian without wrapping through 0°', () => {
    const path = slerpPathToProgress(TOKYO, VANCOUVER, 1, 64)
    expect(path.length).toBeGreaterThan(10)
    for (const [lng, lat] of path) {
      expect(lat).toBeGreaterThan(30)
      expect(lat).toBeLessThan(65)
      expect(Math.abs(lng)).toBeGreaterThan(110)
    }

    const partialProgress = 0.63
    const partialPath = slerpPathToProgress(TOKYO, VANCOUVER, partialProgress, 64)
    const tip = partialPath[partialPath.length - 1]
    const expectedTip = slerpPoint(TOKYO, VANCOUVER, partialProgress)
    expect(tip[0]).toBeCloseTo(expectedTip.lng, 5)
    expect(tip[1]).toBeCloseTo(expectedTip.lat, 5)
  })

  it('computes cardinal and route forward bearings smoothly through s = 1', () => {
    const origin = { lat: 0, lng: 0 }
    expect(computeForwardBearing(origin, { lat: 10, lng: 0 }, 0.5)).toBeCloseTo(0, 1)
    expect(computeForwardBearing(origin, { lat: 0, lng: 10 }, 0.5)).toBeCloseTo(90, 1)
    expect(computeForwardBearing(origin, { lat: -10, lng: 0 }, 0.5)).toBeCloseTo(180, 1)
    expect(computeForwardBearing(origin, { lat: 0, lng: -10 }, 0.5)).toBeCloseTo(270, 1)

    const tpeToTyoBearing = computeForwardBearing(TAIPEI, TOKYO, 0.5)
    expect(tpeToTyoBearing).toBeGreaterThan(35)
    expect(tpeToTyoBearing).toBeLessThan(70)

    // Tokyo -> Vancouver heads northeast/east over the Pacific (never ~270W)
    const tyoToYvrStart = computeForwardBearing(TOKYO, VANCOUVER, 0.05)
    expect(tyoToYvrStart).toBeGreaterThan(20)
    expect(tyoToYvrStart).toBeLessThan(70)

    const nearEnd = computeForwardBearing(TOKYO, VANCOUVER, 0.999)
    const atEnd = computeForwardBearing(TOKYO, VANCOUVER, 1.0)
    expect(Math.abs(nearEnd - atEnd)).toBeLessThan(1.5)
  })

  it('computes shortest longitude span across antimeridian and Web Mercator Y', () => {
    const delta = shortestDeltaLngDeg(TOKYO.lng, VANCOUVER.lng)
    expect(delta).toBeCloseTo(97.1122, 3)

    expect(mercatorY(0)).toBeCloseTo(0.5, 6)
    expect(mercatorY(45)).toBeLessThan(0.5)
    expect(mercatorY(-45)).toBeGreaterThan(0.5)
    expect(mercatorY(45) + mercatorY(-45)).toBeCloseTo(1, 6)

    const distKm = computeGreatCircleDistanceKm(TAIPEI, TOKYO)
    expect(distKm).toBeGreaterThan(2050)
    expect(distKm).toBeLessThan(2160)
  })

  it('produces deterministic [0, 1) hashes for photo tilt seeds', () => {
    const h1 = deterministicHash01('photo-abc-123')
    const h2 = deterministicHash01('photo-abc-123')
    const h3 = deterministicHash01('photo-xyz-999')
    expect(h1).toBe(h2)
    expect(h1).toBeGreaterThanOrEqual(0)
    expect(h1).toBeLessThan(1)
    expect(h1).not.toBe(h3)
  })
})
