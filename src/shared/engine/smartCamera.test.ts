import { describe, expect, it } from 'vitest'
import type { TimelineNode } from '../types/project'
import {
  DEFAULT_STOP_ZOOM,
  DWELL_ZOOM_PUSH,
  GLOBE_MIN_ZOOM,
  MAX_STOP_ZOOM,
  MERCATOR_MIN_ZOOM,
  MIN_STOP_ZOOM,
  computeCameraPitch,
  computeDwellEndZoom,
  computeNodeStopZoom,
  computeOverviewCameraTarget,
  computeTravelZoomProfile,
  evaluateTravelZoom
} from './smartCamera'

function makeNode(id: string, lat: number, lng: number): TimelineNode {
  return {
    id,
    type: 'waypoint',
    timestamp: '2026-05-01T08:00:00.000Z',
    coordinate: { lat, lng },
    placeName: id,
    isCustomPlaceName: true,
    photoIds: [],
    dwellDurationSec: 2,
    clusterRadiusMeters: 0
  }
}

const TAIPEI = { lat: 25.033, lng: 121.5654 }
const TOKYO = { lat: 35.6812, lng: 139.7671 }
const ASAKUSA = { lat: 35.7148, lng: 139.7967 }
const SKYTREE = { lat: 35.7101, lng: 139.8107 }
const VANCOUVER = { lat: 49.2827, lng: -123.1207 }

const VIEWPORT_1080P = { width: 1920, height: 1080 }

describe('smartCamera (Anti-Bounce Smart Zoom)', () => {
  it('computes stop zoom within [10.5, 15.5] and defaults to 13.5', () => {
    expect(computeNodeStopZoom(0)).toBe(DEFAULT_STOP_ZOOM)
    expect(computeNodeStopZoom(-10)).toBe(DEFAULT_STOP_ZOOM)
    expect(computeNodeStopZoom(10000)).toBeGreaterThanOrEqual(MIN_STOP_ZOOM)
    expect(computeNodeStopZoom(5)).toBeLessThanOrEqual(MAX_STOP_ZOOM - DWELL_ZOOM_PUSH)
  })

  it('computes smooth cruise dip for Taipei -> Tokyo long-haul flight', () => {
    const zStart = computeDwellEndZoom(DEFAULT_STOP_ZOOM)
    const zEnd = DEFAULT_STOP_ZOOM
    const profile = computeTravelZoomProfile({
      from: TAIPEI,
      to: TOKYO,
      zStart,
      zEnd,
      viewport: VIEWPORT_1080P,
      projection: 'globe'
    })

    expect(profile.distanceKm).toBeGreaterThan(2050)
    expect(profile.deltaZoomDip).toBeGreaterThan(6)
    expect(profile.zMid).toBeGreaterThan(3)
    expect(profile.zMid).toBeLessThan(7)

    expect(evaluateTravelZoom(profile, 0)).toBeCloseTo(zStart, 6)
    expect(evaluateTravelZoom(profile, 1)).toBeCloseTo(zEnd, 6)

    const midZoom = evaluateTravelZoom(profile, 0.5)
    expect(midZoom).toBeCloseTo(profile.zMid, 5)
    expect(computeCameraPitch(midZoom)).toBeLessThan(10)
    expect(computeCameraPitch(zStart)).toBe(30)
  })

  it('prevents zoom bounce for short Asakusa -> Skytree walk (< 2 km)', () => {
    const zStart = computeDwellEndZoom(DEFAULT_STOP_ZOOM)
    const zEnd = DEFAULT_STOP_ZOOM
    const profile = computeTravelZoomProfile({
      from: ASAKUSA,
      to: SKYTREE,
      zStart,
      zEnd,
      viewport: VIEWPORT_1080P,
      projection: 'globe'
    })

    expect(profile.distanceKm).toBeLessThan(2.0)
    expect(profile.deltaZoomDip).toBe(0)

    for (let step = 0; step <= 20; step++) {
      const z = evaluateTravelZoom(profile, step / 20)
      expect(z).toBeGreaterThanOrEqual(Math.min(zStart, zEnd) - 1e-6)
      expect(z).toBeLessThanOrEqual(Math.max(zStart, zEnd) + 1e-6)
      expect(computeCameraPitch(z)).toBe(30)
    }
  })

  it('suppresses zoom dip when rawDip < 0.8 even if distance >= 2 km', () => {
    // ~2.8 km span where zMid is still very close to stopZoom
    const from = { lat: 35.6812, lng: 139.7671 }
    const to = { lat: 35.702, lng: 139.785 }
    const profile = computeTravelZoomProfile({
      from,
      to,
      zStart: 13.62,
      zEnd: 13.5,
      viewport: VIEWPORT_1080P,
      projection: 'globe'
    })

    expect(profile.distanceKm).toBeGreaterThan(2.0)
    expect(profile.deltaZoomDip).toBe(0)
  })

  it('respects projection minimum zoom for Tokyo -> Vancouver antimeridian flight', () => {
    const globeProfile = computeTravelZoomProfile({
      from: TOKYO,
      to: VANCOUVER,
      zStart: 13.62,
      zEnd: 13.5,
      viewport: VIEWPORT_1080P,
      projection: 'globe'
    })
    const mercatorProfile = computeTravelZoomProfile({
      from: TOKYO,
      to: VANCOUVER,
      zStart: 13.62,
      zEnd: 13.5,
      viewport: VIEWPORT_1080P,
      projection: 'mercator'
    })

    expect(globeProfile.zMid).toBeGreaterThanOrEqual(GLOBE_MIN_ZOOM)
    expect(mercatorProfile.zMid).toBeGreaterThanOrEqual(MERCATOR_MIN_ZOOM)
    expect(globeProfile.deltaZoomDip).toBeGreaterThan(8)
  })

  it('interpolates camera pitch linearly between zoom 5 and 12', () => {
    expect(computeCameraPitch(3)).toBe(0)
    expect(computeCameraPitch(5)).toBe(0)
    expect(computeCameraPitch(8.5)).toBeCloseTo(15, 5)
    expect(computeCameraPitch(12)).toBe(30)
    expect(computeCameraPitch(14)).toBe(30)
  })

  it('frames regional itineraries without dense-region fallback in 3D globe mode', () => {
    const nodes = [
      makeNode('taipei', TAIPEI.lat, TAIPEI.lng),
      makeNode('tokyo', TOKYO.lat, TOKYO.lng),
      makeNode('asakusa', ASAKUSA.lat, ASAKUSA.lng),
      makeNode('skytree', SKYTREE.lat, SKYTREE.lng)
    ]
    const target = computeOverviewCameraTarget({
      nodes,
      photos: {},
      viewport: VIEWPORT_1080P,
      projection: 'globe'
    })

    expect(target.usedDenseFocus).toBe(false)
    expect(target.focusedNodeCount).toBe(4)
    expect(target.center[0]).toBeGreaterThan(125)
    expect(target.center[0]).toBeLessThan(136)
    expect(target.center[1]).toBeGreaterThan(28)
    expect(target.center[1]).toBeLessThan(34)
    expect(target.zoom).toBeGreaterThan(3)
    expect(target.zoom).toBeLessThan(7)
  })

  it('handles antimeridian Pacific overview across Taipei -> Tokyo -> Vancouver', () => {
    const nodes = [
      makeNode('taipei', TAIPEI.lat, TAIPEI.lng),
      makeNode('tokyo', TOKYO.lat, TOKYO.lng),
      makeNode('vancouver', VANCOUVER.lat, VANCOUVER.lng)
    ]
    const target = computeOverviewCameraTarget({
      nodes,
      photos: {},
      viewport: VIEWPORT_1080P,
      projection: 'globe'
    })

    expect(target.usedDenseFocus).toBe(false)
    expect(Math.abs(target.center[0])).toBeGreaterThan(140)
    expect(target.zoom).toBeGreaterThanOrEqual(GLOBE_MIN_ZOOM)
  })

  it('focuses on densest region in 3D globe mode when markers span globally, while mercator fits all', () => {
    const nodes = [
      makeNode('tokyo', 35.6812, 139.7671),
      makeNode('osaka', 34.6937, 135.5023),
      makeNode('kyoto', 35.0116, 135.7681),
      makeNode('fukuoka', 33.5902, 130.4017),
      makeNode('sapporo', 43.0618, 141.3545),
      makeNode('london', 51.5072, -0.1276),
      makeNode('new-york', 40.7128, -74.006)
    ]

    const globeTarget = computeOverviewCameraTarget({
      nodes,
      photos: {},
      viewport: VIEWPORT_1080P,
      projection: 'globe'
    })
    expect(globeTarget.usedDenseFocus).toBe(true)
    expect(globeTarget.focusedNodeCount).toBe(5)
    expect(globeTarget.totalNodeCount).toBe(7)
    expect(globeTarget.center[0]).toBeGreaterThan(130)
    expect(globeTarget.center[0]).toBeLessThan(145)
    expect(globeTarget.center[1]).toBeGreaterThan(33)
    expect(globeTarget.center[1]).toBeLessThan(44)

    const mercatorTarget = computeOverviewCameraTarget({
      nodes,
      photos: {},
      viewport: VIEWPORT_1080P,
      projection: 'mercator'
    })
    expect(mercatorTarget.usedDenseFocus).toBe(false)
    expect(mercatorTarget.focusedNodeCount).toBe(7)
    expect(mercatorTarget.zoom).toBeGreaterThanOrEqual(MERCATOR_MIN_ZOOM)
    expect(mercatorTarget.zoom).toBeLessThan(globeTarget.zoom)
  })

  it('focuses on densest region on portrait 9:16 for wide East-West trips in both globe and mercator', () => {
    const nodes = [
      makeNode('tokyo', 35.6812, 139.7671),
      makeNode('osaka', 34.6937, 135.5023),
      makeNode('kyoto', 35.0116, 135.7681),
      makeNode('fukuoka', 33.5902, 130.4017),
      makeNode('london', 51.5072, -0.1276)
    ]
    const portrait1080 = { width: 1080, height: 1920 }

    const landscapeGlobe = computeOverviewCameraTarget({
      nodes,
      photos: {},
      viewport: VIEWPORT_1080P,
      projection: 'globe'
    })
    const landscapeMercator = computeOverviewCameraTarget({
      nodes,
      photos: {},
      viewport: VIEWPORT_1080P,
      projection: 'mercator'
    })
    expect(landscapeGlobe.usedDenseFocus).toBe(false)
    expect(landscapeMercator.usedDenseFocus).toBe(false)

    const portraitGlobe = computeOverviewCameraTarget({
      nodes,
      photos: {},
      viewport: portrait1080,
      projection: 'globe'
    })
    const portraitMercator = computeOverviewCameraTarget({
      nodes,
      photos: {},
      viewport: portrait1080,
      projection: 'mercator'
    })

    for (const target of [portraitGlobe, portraitMercator]) {
      expect(target.usedDenseFocus).toBe(true)
      expect(target.focusedNodeCount).toBe(4)
      expect(target.totalNodeCount).toBe(5)
      expect(target.center[0]).toBeGreaterThan(128)
      expect(target.center[0]).toBeLessThan(145)
    }

    // Resolution independence (WYSIWYG): preview 540x960 and 4K 2160x3840 pick identical focus
    const previewPortrait = computeOverviewCameraTarget({
      nodes,
      photos: {},
      viewport: { width: 540, height: 960 },
      projection: 'mercator'
    })
    const fourKPortrait = computeOverviewCameraTarget({
      nodes,
      photos: {},
      viewport: { width: 2160, height: 3840 },
      projection: 'mercator'
    })
    expect(previewPortrait.usedDenseFocus).toBe(fourKPortrait.usedDenseFocus)
    expect(previewPortrait.focusedNodeIndices).toEqual(fourKPortrait.focusedNodeIndices)
    expect(previewPortrait.center[0]).toBeCloseTo(fourKPortrait.center[0], 6)
    expect(previewPortrait.center[1]).toBeCloseTo(fourKPortrait.center[1], 6)
  })

  it('keeps regional and North-South itineraries uncropped on portrait 9:16', () => {
    const portrait1080 = { width: 1080, height: 1920 }
    const regional = [
      makeNode('taipei', TAIPEI.lat, TAIPEI.lng),
      makeNode('tokyo', TOKYO.lat, TOKYO.lng),
      makeNode('asakusa', ASAKUSA.lat, ASAKUSA.lng),
      makeNode('skytree', SKYTREE.lat, SKYTREE.lng)
    ]
    const northSouth = [
      makeNode('tokyo', TOKYO.lat, TOKYO.lng),
      makeNode('sydney', -33.8688, 151.2093)
    ]

    for (const projection of ['globe', 'mercator'] as const) {
      expect(
        computeOverviewCameraTarget({
          nodes: regional,
          photos: {},
          viewport: portrait1080,
          projection
        }).usedDenseFocus
      ).toBe(false)
      expect(
        computeOverviewCameraTarget({
          nodes: northSouth,
          photos: {},
          viewport: portrait1080,
          projection
        }).usedDenseFocus
      ).toBe(false)
    }
  })
})
