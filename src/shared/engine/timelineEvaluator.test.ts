import { describe, expect, it } from 'vitest'
import { createEmptyProject } from '../constants/defaults'
import type { PhotoItem, TourProject } from '../types/project'
import { createPhase3DemoItinerary } from '../utils/demoItinerary'
import { computeTotalDurationSec } from '../utils/timelineDuration'
import {
  buildOverviewTitle,
  buildTimelineSchedule,
  evaluateTimelineState,
  getNodeStartTimeSec
} from './timelineEvaluator'

const VIEWPORT = { width: 1280, height: 720 }

function makeDemoProject(): TourProject {
  const base = createEmptyProject()
  const demo = createPhase3DemoItinerary()
  return {
    ...base,
    name: demo.name,
    nodes: demo.nodes,
    segments: demo.segments
  }
}

function makePhoto(id: string, capturedAt: string, hidden = false): PhotoItem {
  return {
    id,
    sourcePath: `C:/photos/${id}.jpg`,
    fileName: `${id}.jpg`,
    capturedAt,
    timeSource: 'exif',
    gps: { lat: 25.033, lng: 121.5654 },
    gpsSource: 'exif',
    width: 1600,
    height: 1200,
    thumbKey: `${id}_thumb.jpg`,
    previewKey: `${id}_preview.jpg`,
    hidden
  }
}

describe('evaluateTimelineState (Deterministic Timeline & Phase 3 Acceptance)', () => {
  it('returns EMPTY state safely when project has no nodes', () => {
    const empty = createEmptyProject()
    const frame = evaluateTimelineState(empty, 3.5, VIEWPORT)
    expect(frame.phase).toBe('EMPTY')
    expect(frame.totalDurationSec).toBe(0)
    expect(frame.vehicle).toBeNull()
    expect(frame.activePhotos).toEqual([])
    expect(frame.hud.opacity).toBe(0)
  })

  it('passes full Phase 3 acceptance route: Taipei -> Tokyo -> Asakusa -> Skytree -> Vancouver', () => {
    const project = makeDemoProject()
    const schedule = buildTimelineSchedule(project)
    expect(schedule.spans.length).toBe(10) // 5 DWELL + 4 TRAVEL + 1 OVERVIEW
    expect(schedule.totalDurationSec).toBeCloseTo(
      computeTotalDurationSec(project.nodes, project.segments, project.canvas.globalSpeedMultiplier),
      6
    )

    let prevFrame = evaluateTimelineState(project, 0, VIEWPORT)
    const dt = 0.05

    for (let t = dt; t <= schedule.totalDurationSec; t += dt) {
      const frame = evaluateTimelineState(project, t, VIEWPORT)

      expect(Number.isFinite(frame.camera.center[0])).toBe(true)
      expect(Number.isFinite(frame.camera.center[1])).toBe(true)
      expect(Number.isFinite(frame.camera.zoom)).toBe(true)
      expect(Number.isFinite(frame.camera.pitch)).toBe(true)

      // Smooth camera continuity across DWELL <-> TRAVEL transitions (no sudden jumps)
      expect(Math.abs(frame.camera.zoom - prevFrame.camera.zoom)).toBeLessThan(0.65)
      expect(Math.abs(frame.camera.pitch - prevFrame.camera.pitch)).toBeLessThan(3.5)

      if (frame.phase === 'TRAVEL' && frame.vehicle) {
        // Active route tip matches vehicle position
        const activeFeatures = frame.activeRouteGeoJson.features
        if (activeFeatures.length > 0) {
          const lastFeature = activeFeatures[activeFeatures.length - 1]
          if (lastFeature.geometry.type === 'LineString') {
            const coords = lastFeature.geometry.coordinates
            const tip = coords[coords.length - 1]
            expect(tip[0]).toBeCloseTo(frame.vehicle.lng, 4)
            expect(tip[1]).toBeCloseTo(frame.vehicle.lat, 4)
          }
        }

        // Antimeridian split check: no LineString segment jumps > 180 deg longitude
        for (const f of activeFeatures) {
          if (f.geometry.type !== 'LineString') continue
          for (let i = 1; i < f.geometry.coordinates.length; i++) {
            const dLng = Math.abs(f.geometry.coordinates[i][0] - f.geometry.coordinates[i - 1][0])
            expect(dLng).toBeLessThanOrEqual(180)
          }
        }
      }

      prevFrame = frame
    }

    // Specific check: Asakusa -> Skytree short walk must never dip below 13.5 zoom
    const walkSpan = schedule.spans.find(
      (s) => s.kind === 'TRAVEL' && s.segment.id === 'demo-seg-asakusa-skytree'
    )
    expect(walkSpan).toBeDefined()
    if (walkSpan) {
      const midWalk = evaluateTimelineState(
        project,
        (walkSpan.startSec + walkSpan.endSec) / 2,
        VIEWPORT
      )
      expect(midWalk.phase).toBe('TRAVEL')
      expect(midWalk.camera.zoom).toBeGreaterThanOrEqual(13.5)
      expect(midWalk.vehicle?.mode).toBe('walk')
    }

    // Specific check: Skytree -> Vancouver antimeridian flight stays in Pacific hemisphere
    const pacificSpan = schedule.spans.find(
      (s) => s.kind === 'TRAVEL' && s.segment.id === 'demo-seg-skytree-yvr'
    )
    expect(pacificSpan).toBeDefined()
    if (pacificSpan) {
      const midFlight = evaluateTimelineState(
        project,
        (pacificSpan.startSec + pacificSpan.endSec) / 2,
        VIEWPORT
      )
      expect(midFlight.phase).toBe('TRAVEL')
      expect(midFlight.vehicle?.mode).toBe('plane')
      expect(Math.abs(midFlight.camera.center[0])).toBeGreaterThan(110)
      expect(midFlight.vehicle?.arcAltitudeRatio).toBeGreaterThan(0.95)
    }
  })

  it('is strictly deterministic across arbitrary seek order (t1 -> t2 -> t1)', () => {
    const project = makeDemoProject()
    const a = evaluateTimelineState(project, 4.25, VIEWPORT)
    evaluateTimelineState(project, 15.1, VIEWPORT)
    const b = evaluateTimelineState(project, 4.25, VIEWPORT)
    expect(a).toEqual(b)
  })

  it('evaluates multi-photo dwell carousel deterministically and honors hidden & diary tilt', () => {
    const base = createEmptyProject()
    const p1 = makePhoto('p1', '2026-05-01T08:00:00.000Z', false)
    const pHidden = makePhoto('p2', '2026-05-01T08:01:00.000Z', true)
    const p3 = makePhoto('p3', '2026-05-01T08:02:00.000Z', false)

    const project: TourProject = {
      ...base,
      canvas: { ...base.canvas, theme: 'diary' },
      photos: { p1, p2: pHidden, p3 },
      nodes: [
        {
          id: 'n1',
          type: 'photo-cluster',
          timestamp: p1.capturedAt,
          coordinate: { lat: 25.033, lng: 121.5654 },
          placeName: '台北',
          isCustomPlaceName: false,
          photoIds: ['p1', 'p2', 'p3'],
          dwellDurationSec: 3.2,
          clusterRadiusMeters: 40
        }
      ],
      segments: []
    }

    const slot1 = evaluateTimelineState(project, 0.8, VIEWPORT)
    expect(slot1.activePhotos).toHaveLength(1)
    expect(slot1.activePhotos[0].photoId).toBe('p1')
    expect(slot1.activePhotos[0].totalInNode).toBe(2)
    expect(slot1.activePhotos[0].opacity).toBeCloseTo(1, 4)
    expect(slot1.activePhotos[0].rotationDeg).toBeGreaterThanOrEqual(-3.5)
    expect(slot1.activePhotos[0].rotationDeg).toBeLessThanOrEqual(3.5)

    // Hard cut inside cluster: no fade-out at end of slot 1 and no fade-in at start of slot 2
    const endOfSlot1 = evaluateTimelineState(project, 1.59, VIEWPORT)
    expect(endOfSlot1.activePhotos).toHaveLength(1)
    expect(endOfSlot1.activePhotos[0].photoId).toBe('p1')
    expect(endOfSlot1.activePhotos[0].opacity).toBe(1)
    expect(endOfSlot1.activePhotos[0].scale).toBe(1)
    expect(endOfSlot1.activePhotos[0].offsetY).toBe(0)

    const startOfSlot2 = evaluateTimelineState(project, 1.601, VIEWPORT)
    expect(startOfSlot2.activePhotos).toHaveLength(1)
    expect(startOfSlot2.activePhotos[0].photoId).toBe('p3')
    expect(startOfSlot2.activePhotos[0].opacity).toBe(1)
    expect(startOfSlot2.activePhotos[0].scale).toBe(1)
    expect(startOfSlot2.activePhotos[0].offsetY).toBe(0)

    // End of single/final node stays visible on last photo
    const atEnd = evaluateTimelineState(project, 3.2, VIEWPORT)
    expect(atEnd.activePhotos).toHaveLength(1)
    expect(atEnd.activePhotos[0].photoId).toBe('p3')
    expect(atEnd.activePhotos[0].opacity).toBeCloseTo(1, 4)
  })

  it('honors showHud toggle and smoothly applies/relaxes camera avoidance padding', () => {
    const base = makeDemoProject()
    const p1 = makePhoto('p1', base.nodes[0].timestamp)
    const project: TourProject = {
      ...base,
      canvas: { ...base.canvas, showHud: false, photoCardSize: 'M', photoCardPosition: 'middle-right' },
      photos: { p1 },
      nodes: [
        { ...base.nodes[0], photoIds: ['p1'] },
        ...base.nodes.slice(1)
      ]
    }

    const dwellFrame = evaluateTimelineState(project, 0.5, VIEWPORT)
    expect(dwellFrame.phase).toBe('DWELL')
    expect(dwellFrame.hud.visible).toBe(false)
    expect(dwellFrame.hud.opacity).toBe(0)
    const hasPadding =
      dwellFrame.camera.padding.left > 0 ||
      dwellFrame.camera.padding.right > 0 ||
      dwellFrame.camera.padding.top > 0 ||
      dwellFrame.camera.padding.bottom > 0
    expect(hasPadding).toBe(true)

    // At mid-travel between node 0 (photo) and node 1 (waypoint), padding relaxes to zero
    const midTravel = evaluateTimelineState(project, 2.0 + 3.5 / 2, VIEWPORT)
    expect(midTravel.phase).toBe('TRAVEL')
    expect(midTravel.camera.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
  })

  it('keeps camera padding continuous on photo arrival and departure without 1-frame snap', () => {
    const base = makeDemoProject()
    const p1 = makePhoto('p1', base.nodes[0].timestamp)
    const p2 = makePhoto('p2', base.nodes[1].timestamp)
    const project: TourProject = {
      ...base,
      canvas: { ...base.canvas, photoCardSize: 'M', photoCardPosition: 'middle-right' },
      photos: { p1, p2 },
      nodes: [
        { ...base.nodes[0], photoIds: ['p1'], dwellDurationSec: 2.0 },
        { ...base.nodes[1], photoIds: ['p2'], dwellDurationSec: 2.0 }
      ],
      segments: [base.segments[0]]
    }

    const schedule = buildTimelineSchedule(project)
    const node0Dwell = schedule.spans[0]
    const travel = schedule.spans[1]
    const node1Dwell = schedule.spans[2]

    // At exact t = 0 (opacity <= 0.001 so activePhotos is empty), padding must already match frame 1
    const f0 = evaluateTimelineState(project, 0, VIEWPORT)
    const f1 = evaluateTimelineState(project, 1 / 30, VIEWPORT)
    expect(f0.activePhotos).toEqual([])
    expect(f1.activePhotos).toHaveLength(1)
    expect(f0.camera.padding).toEqual(f1.camera.padding)
    expect(f0.camera.padding.right).toBeGreaterThan(0)

    // Transition from Node 0 DWELL -> TRAVEL has zero padding jump
    const dwellEnd = evaluateTimelineState(project, node0Dwell.endSec - 1e-4, VIEWPORT)
    const travelStart = evaluateTimelineState(project, travel.startSec + 1e-4, VIEWPORT)
    expect(dwellEnd.camera.padding).toEqual(travelStart.camera.padding)

    // Transition from TRAVEL -> Node 1 DWELL (exact arrival where activePhotos is empty) has zero jump
    const travelEnd = evaluateTimelineState(project, travel.endSec - 1e-4, VIEWPORT)
    const arrival0 = evaluateTimelineState(project, node1Dwell.startSec, VIEWPORT)
    const arrival1 = evaluateTimelineState(project, node1Dwell.startSec + 1 / 30, VIEWPORT)
    expect(arrival0.activePhotos).toEqual([])
    expect(arrival1.activePhotos).toHaveLength(1)
    expect(travelEnd.camera.padding).toEqual(arrival0.camera.padding)
    expect(arrival0.camera.padding).toEqual(arrival1.camera.padding)
  })

  it('appends a smooth OVERVIEW zoom-out finale after the final photo fades out', () => {
    const base = makeDemoProject()
    const p1 = makePhoto('p1', base.nodes[0].timestamp)
    const p2 = makePhoto('p2', base.nodes[1].timestamp)
    const project: TourProject = {
      ...base,
      canvas: { ...base.canvas, projection: 'globe', photoCardSize: 'M', photoCardPosition: 'middle-right' },
      photos: { p1, p2 },
      nodes: [
        { ...base.nodes[0], photoIds: ['p1'], dwellDurationSec: 2.0 },
        { ...base.nodes[1], photoIds: ['p2'], dwellDurationSec: 2.0 }
      ],
      segments: [base.segments[0]]
    }

    const schedule = buildTimelineSchedule(project)
    const finalDwell = schedule.spans[2]
    const overviewSpan = schedule.spans[3]
    expect(finalDwell.kind).toBe('DWELL')
    expect(overviewSpan.kind).toBe('OVERVIEW')

    // Last photo fades out cleanly at the end of the final DWELL before OVERVIEW
    const finalDwellEnd = evaluateTimelineState(project, finalDwell.endSec - 1e-4, VIEWPORT)
    expect(finalDwellEnd.activePhotos).toEqual([])

    const overviewStart = evaluateTimelineState(project, overviewSpan.startSec, VIEWPORT)
    const overviewEnd = evaluateTimelineState(project, schedule.totalDurationSec, VIEWPORT)
    expect(overviewStart.phase).toBe('OVERVIEW')
    expect(overviewEnd.phase).toBe('OVERVIEW')
    expect(overviewEnd.activePhotos).toEqual([])
    expect(overviewEnd.vehicle).toBeNull()
    expect(overviewEnd.camera.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
    expect(overviewEnd.camera.zoom).toBeLessThan(overviewStart.camera.zoom - 4)
    expect(overviewEnd.completedRouteGeoJson.features.length).toBeGreaterThanOrEqual(1)
    expect(overviewEnd.nodesGeoJson.features).toHaveLength(2)
    expect(
      overviewEnd.nodesGeoJson.features.every((f) => f.properties?.status === 'visited')
    ).toBe(true)
    expect(overviewEnd.hud.subtitle).toContain('2 個地點')
  })

  it('activates dense-region focus indicator in OVERVIEW HUD for wide global 3D globe trips', () => {
    const base = createEmptyProject()
    const makeStop = (id: string, lat: number, lng: number, iso: string) => ({
      id,
      type: 'waypoint' as const,
      timestamp: iso,
      coordinate: { lat, lng },
      placeName: id,
      isCustomPlaceName: true,
      photoIds: [],
      dwellDurationSec: 1.5,
      clusterRadiusMeters: 0
    })

    const nodes = [
      makeStop('東京', 35.6812, 139.7671, '2026-05-01T08:00:00.000Z'),
      makeStop('大阪', 34.6937, 135.5023, '2026-05-02T08:00:00.000Z'),
      makeStop('京都', 35.0116, 135.7681, '2026-05-03T08:00:00.000Z'),
      makeStop('福岡', 33.5902, 130.4017, '2026-05-04T08:00:00.000Z'),
      makeStop('倫敦', 51.5072, -0.1276, '2026-05-06T08:00:00.000Z'),
      makeStop('紐約', 40.7128, -74.006, '2026-05-08T08:00:00.000Z')
    ]
    const project: TourProject = {
      ...base,
      canvas: { ...base.canvas, projection: 'globe' },
      nodes,
      segments: nodes.slice(0, -1).map((n, i) => ({
        id: `seg-${i}`,
        fromNodeId: n.id,
        toNodeId: nodes[i + 1].id,
        transportMode: 'plane' as const,
        durationSec: 2.0,
        speedMultiplier: 1.0
      }))
    }

    const schedule = buildTimelineSchedule(project)
    const endGlobe = evaluateTimelineState(project, schedule.totalDurationSec, VIEWPORT)
    expect(endGlobe.phase).toBe('OVERVIEW')
    expect(endGlobe.hud.subtitle).toContain('重點 4/6')
    expect(endGlobe.camera.center[0]).toBeGreaterThan(128)
    expect(endGlobe.camera.center[0]).toBeLessThan(145)
  })

  it('builds scope-aware overview titles for local, cross-city, round-trip, and multi-country itineraries', () => {
    const mk = (
      placeName: string,
      lat: number,
      lng: number,
      city?: string,
      country?: string
    ) => ({
      id: placeName,
      type: 'waypoint' as const,
      timestamp: '2026-05-01T08:00:00.000Z',
      coordinate: { lat, lng },
      placeName,
      city,
      country,
      isCustomPlaceName: true,
      photoIds: [],
      dwellDurationSec: 2,
      clusterRadiusMeters: 0
    })

    // Same-city local trip keeps specific place names
    expect(
      buildOverviewTitle([
        mk('淺草寺', 35.7148, 139.7967, '東京都', '日本'),
        mk('東京晴空塔', 35.7101, 139.8107, '東京都', '日本')
      ])
    ).toBe('淺草寺 → 東京晴空塔')

    // Cross-city 2-city trip shows city names only
    expect(
      buildOverviewTitle([
        mk('台北 101', 25.033, 121.5654, '台北市', '台灣'),
        mk('東京車站', 35.6812, 139.7671, '東京都', '日本'),
        mk('淺草寺', 35.7148, 139.7967, '東京都', '日本')
      ])
    ).toBe('台北市 → 東京都')

    // Cross-city 3-city trip shows city chain
    expect(
      buildOverviewTitle([
        mk('台北 101', 25.033, 121.5654, '台北市', '台灣'),
        mk('東京車站', 35.6812, 139.7671, '東京都', '日本'),
        mk('溫哥華市中心', 49.2827, -123.1207, '溫哥華', '加拿大')
      ])
    ).toBe('台北市 → 東京都 → 溫哥華')

    // Cross-city round-trip
    expect(
      buildOverviewTitle([
        mk('台北 101', 25.033, 121.5654, '台北市', '台灣'),
        mk('東京車站', 35.6812, 139.7671, '東京都', '日本'),
        mk('松山機場', 25.0697, 121.5525, '台北市', '台灣')
      ])
    ).toBe('台北市 ⇄ 東京都')

    // Multi-country long-haul with >= 4 city transitions summarizes by country
    const globalNodes = [
      mk('東京車站', 35.6812, 139.7671, '東京都', '日本'),
      mk('大阪城', 34.6873, 135.5262, '大阪市', '日本'),
      mk('清水寺', 34.9949, 135.785, '京都市', '日本'),
      mk('大笨鐘', 51.5007, -0.1246, '倫敦', '英國'),
      mk('自由女神', 40.6892, -74.0445, '紐約', '美國')
    ]
    expect(buildOverviewTitle(globalNodes)).toBe('日本 → 英國 → 美國')

    // Verify 3D globe dense-region overview and portrait Mercator overview still summarize the entire itinerary
    const base = createEmptyProject()
    const globeProj: TourProject = {
      ...base,
      canvas: { ...base.canvas, projection: 'globe' },
      nodes: [
        ...globalNodes.slice(0, 3),
        mk('博多車站', 33.59, 130.42, '福岡市', '日本'),
        ...globalNodes.slice(3)
      ],
      segments: []
    }
    const gSched = buildTimelineSchedule(globeProj)
    const gOverview = evaluateTimelineState(globeProj, gSched.totalDurationSec, VIEWPORT)
    expect(gOverview.hud.placeName).toBe('日本 → 英國 → 美國')
    expect(gOverview.hud.subtitle).toContain('重點 4/6')
    expect(gOverview.camera.center[0]).toBeGreaterThan(128)
    expect(gOverview.camera.center[0]).toBeLessThan(145)

    const mercProj: TourProject = {
      ...globeProj,
      canvas: { ...globeProj.canvas, projection: 'mercator' }
    }
    const mSched = buildTimelineSchedule(mercProj)
    const mOverview = evaluateTimelineState(mercProj, mSched.totalDurationSec, VIEWPORT)
    expect(mOverview.hud.placeName).toBe('日本 → 英國 → 美國')

    const mPortraitOverview = evaluateTimelineState(mercProj, mSched.totalDurationSec, {
      width: 1080,
      height: 1920
    })
    expect(mPortraitOverview.hud.placeName).toBe('日本 → 英國 → 美國')
    expect(mPortraitOverview.hud.subtitle).toContain('重點 4/6')
    expect(mPortraitOverview.camera.center[0]).toBeGreaterThan(128)
    expect(mPortraitOverview.camera.center[0]).toBeLessThan(145)
  })

  it('returns null vehicle when transportMode is none and scales with globalSpeedMultiplier', () => {
    const project = makeDemoProject()
    project.segments[0] = { ...project.segments[0], transportMode: 'none' }

    const startNode2 = getNodeStartTimeSec(project, 'demo-tokyo')
    expect(startNode2).toBeCloseTo(2.0 + 3.5, 6)

    const midNone = evaluateTimelineState(project, 3.75, VIEWPORT)
    expect(midNone.phase).toBe('TRAVEL')
    expect(midNone.vehicle).toBeNull()

    const total1x = buildTimelineSchedule(project).totalDurationSec
    const fastProject: TourProject = {
      ...project,
      canvas: { ...project.canvas, globalSpeedMultiplier: 2.0 }
    }
    const total2x = buildTimelineSchedule(fastProject).totalDurationSec
    expect(total2x).toBeCloseTo(total1x / 2, 5)
  })
})
