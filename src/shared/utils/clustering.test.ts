import { describe, expect, it } from 'vitest'
import type { PhotoItem } from '../types/project'
import {
  clusterPhotosIntoNodes,
  mergeLocatedPhotosIntoTimeline,
  reclusterAllPhotos,
  reconcileSegments,
  suggestTransportMode
} from './clustering'
import { computeTotalDurationSec } from './timelineDuration'
import {
  addWaypointNode,
  deleteNodesBatchOp,
  deleteTimelineNode,
  extractPhotoFromNode,
  getOriginalNodeCoordinate,
  resetNodesCoordinateBatchOp,
  updateNodesBatchOp,
  updateSegmentsBatchOp
} from './timelineOps'

function makePhoto(overrides: Partial<PhotoItem> & { id: string }): PhotoItem {
  return {
    sourcePath: `/photos/${overrides.id}.jpg`,
    fileName: `${overrides.id}.jpg`,
    capturedAt: '2026-05-01T09:00:00.000Z',
    timeSource: 'exif',
    gps: { lat: 35.7148, lng: 139.7967 },
    gpsSource: 'exif',
    width: 1600,
    height: 1200,
    thumbKey: `${overrides.id}_thumb.webp`,
    previewKey: `${overrides.id}_preview.webp`,
    hidden: false,
    ...overrides
  }
}

describe('clustering & timeline operations', () => {
  it('clusters nearby photos within time gap and separates distant or late ones', () => {
    const p1 = makePhoto({
      id: 'p1',
      capturedAt: '2026-05-01T09:00:00.000Z',
      gps: { lat: 35.7148, lng: 139.7967 }
    })
    const p2 = makePhoto({
      id: 'p2',
      capturedAt: '2026-05-01T09:10:00.000Z',
      gps: { lat: 35.7152, lng: 139.797 } // ~50m away
    })
    const p3 = makePhoto({
      id: 'p3',
      capturedAt: '2026-05-01T09:25:00.000Z',
      gps: { lat: 35.7101, lng: 139.8107 } // ~1.37km away (Skytree)
    })
    const p4NoGps = makePhoto({
      id: 'p4',
      capturedAt: '2026-05-01T09:12:00.000Z',
      gps: null,
      gpsSource: 'none'
    })

    const nodes = clusterPhotosIntoNodes([p3, p1, p4NoGps, p2], {
      radiusMeters: 200,
      maxGapMinutes: 60
    })

    expect(nodes).toHaveLength(2)
    expect(nodes[0].photoIds).toEqual(['p1', 'p2'])
    expect(nodes[0].dwellDurationSec).toBe(3.2) // 2.0 + 1.2
    expect(nodes[1].photoIds).toEqual(['p3'])
    expect(nodes[1].dwellDurationSec).toBe(2.0)
  })

  it('merges newly located photos into matching clusters and preserves custom place names', () => {
    const p1 = makePhoto({
      id: 'p1',
      capturedAt: '2026-05-01T09:00:00.000Z',
      gps: { lat: 35.7148, lng: 139.7967 }
    })
    const initialNodes = clusterPhotosIntoNodes([p1], { radiusMeters: 200, maxGapMinutes: 60 })
    initialNodes[0].placeName = '淺草雷門'
    initialNodes[0].isCustomPlaceName = true

    const p2PendingNowLocated = makePhoto({
      id: 'p2',
      capturedAt: '2026-05-01T09:15:00.000Z',
      gps: { lat: 35.715, lng: 139.7969 },
      gpsSource: 'manual'
    })
    const p3Separate = makePhoto({
      id: 'p3',
      capturedAt: '2026-05-01T14:00:00.000Z',
      gps: { lat: 35.658, lng: 139.7016 } // Shibuya
    })

    const merged = mergeLocatedPhotosIntoTimeline(
      initialNodes,
      [],
      { p1, p2: p2PendingNowLocated, p3: p3Separate },
      ['p2', 'p3'],
      { radiusMeters: 200, maxGapMinutes: 60 }
    )

    expect(merged.nodes).toHaveLength(2)
    expect(merged.nodes[0].placeName).toBe('淺草雷門')
    expect(merged.nodes[0].photoIds).toEqual(['p1', 'p2'])
    expect(merged.nodes[1].photoIds).toEqual(['p3'])
    expect(merged.affectedNodeIds).toEqual([merged.nodes[1].id])
    expect(merged.segments).toHaveLength(1)
  })

  it('supports splitting a cluster photo, adding waypoints, deleting nodes, and duration math', () => {
    const p1 = makePhoto({ id: 'p1', capturedAt: '2026-05-01T09:00:00.000Z' })
    const p2 = makePhoto({ id: 'p2', capturedAt: '2026-05-01T09:05:00.000Z' })
    const photos = { p1, p2 }
    const nodes = clusterPhotosIntoNodes([p1, p2], { radiusMeters: 200, maxGapMinutes: 60 })

    const split = extractPhotoFromNode(nodes, [], photos, nodes[0].id, 'p2')
    expect(split.newNodeId).toBeTruthy()
    expect(split.nodes).toHaveLength(2)
    expect(split.segments).toHaveLength(1)

    const withWaypoint = addWaypointNode(split.nodes, split.segments, {
      coordinate: { lat: 35.6812, lng: 139.7671 },
      timestamp: '2026-05-01T09:02:30.000Z',
      placeName: '東京車站'
    })
    expect(withWaypoint.nodes).toHaveLength(3)
    expect(withWaypoint.nodes[1].type).toBe('waypoint')
    expect(withWaypoint.nodes[1].placeName).toBe('東京車站')
    expect(withWaypoint.segments).toHaveLength(2)

    const totalAt1x = computeTotalDurationSec(withWaypoint.nodes, withWaypoint.segments, 1.0)
    const totalAt2x = computeTotalDurationSec(withWaypoint.nodes, withWaypoint.segments, 2.0)
    expect(totalAt1x).toBeCloseTo(totalAt2x * 2, 1)

    const afterDelete = deleteTimelineNode(
      withWaypoint.nodes,
      withWaypoint.segments,
      photos,
      withWaypoint.nodes[0].id
    )
    expect(afterDelete.nodes).toHaveLength(2)
    expect(afterDelete.photos['p1']).toBeUndefined()
    expect(afterDelete.photos['p2']).toBeDefined()
  })

  it('suggests transport mode based on distance thresholds', () => {
    const taipei = { lat: 25.033, lng: 121.5654 }
    const tokyo = { lat: 35.6812, lng: 139.7671 }
    const kaohsiung = { lat: 22.6273, lng: 120.3014 }
    const taipeiMain = { lat: 25.0478, lng: 121.517 }
    const near101 = { lat: 25.035, lng: 121.566 }

    expect(suggestTransportMode(taipei, tokyo)).toBe('plane')
    expect(suggestTransportMode(taipei, kaohsiung)).toBe('train')
    expect(suggestTransportMode(taipei, taipeiMain)).toBe('car')
    expect(suggestTransportMode(taipei, near101)).toBe('walk')
  })

  it('computes original photo centroid for restoring modified node location and returns null for waypoints', () => {
    const p1 = makePhoto({
      id: 'p1',
      gps: { lat: 35.7148, lng: 139.7967 },
      gpsSource: 'exif'
    })
    const p2 = makePhoto({
      id: 'p2',
      gps: { lat: 35.7152, lng: 139.7971 },
      gpsSource: 'exif'
    })
    const photos = { p1, p2 }
    const nodes = clusterPhotosIntoNodes([p1, p2], { radiusMeters: 200, maxGapMinutes: 60 })
    const movedNode = {
      ...nodes[0],
      coordinate: { lat: 35.6812, lng: 139.7671 }
    }

    const restored = getOriginalNodeCoordinate(movedNode, photos)
    expect(restored).not.toBeNull()
    expect(restored!.lat).toBeCloseTo(35.715, 4)
    expect(restored!.lng).toBeCloseTo(139.7969, 4)

    const withWaypoint = addWaypointNode(nodes, [], {
      coordinate: { lat: 35.6812, lng: 139.7671 },
      timestamp: '2026-05-01T10:00:00.000Z',
      placeName: '東京車站'
    })
    const waypoint = withWaypoint.nodes.find((n) => n.type === 'waypoint')!
    expect(getOriginalNodeCoordinate(waypoint, photos)).toBeNull()
  })

  it('supports batch node and segment updates, coordinate reset, and batch deletion', () => {
    const p1 = makePhoto({
      id: 'p1',
      capturedAt: '2026-05-01T08:00:00.000Z',
      gps: { lat: 35.7148, lng: 139.7967 }
    })
    const p2 = makePhoto({
      id: 'p2',
      capturedAt: '2026-05-01T11:00:00.000Z',
      gps: { lat: 35.658, lng: 139.7016 }
    })
    const p3 = makePhoto({
      id: 'p3',
      capturedAt: '2026-05-01T15:00:00.000Z',
      gps: { lat: 35.6812, lng: 139.7671 }
    })

    const photos = { p1, p2, p3 }
    const nodes = clusterPhotosIntoNodes([p1, p2, p3], {
      radiusMeters: 200,
      maxGapMinutes: 60
    })
    const segments = reconcileSegments(nodes, [])
    expect(nodes).toHaveLength(3)
    expect(segments).toHaveLength(2)

    const targetNodeIds = [nodes[0].id, nodes[1].id]
    const batchEdited = updateNodesBatchOp(nodes, segments, photos, targetNodeIds, {
      placeName: '東京市區',
      dwellDurationSec: 4.5,
      photosHidden: true,
      coordinate: { lat: 35.69, lng: 139.75 }
    })

    expect(batchEdited.nodes[0].placeName).toBe('東京市區')
    expect(batchEdited.nodes[1].placeName).toBe('東京市區')
    expect(batchEdited.nodes[0].dwellDurationSec).toBe(4.5)
    expect(batchEdited.photos['p1'].hidden).toBe(true)
    expect(batchEdited.photos['p2'].hidden).toBe(true)
    expect(batchEdited.photos['p3'].hidden).toBe(false)

    const resetResult = resetNodesCoordinateBatchOp(
      batchEdited.nodes,
      batchEdited.photos,
      targetNodeIds
    )
    expect(resetResult.restoredNodeIds).toEqual(targetNodeIds)
    expect(resetResult.nodes[0].coordinate.lat).toBeCloseTo(35.7148, 4)
    expect(resetResult.nodes[1].coordinate.lat).toBeCloseTo(35.658, 4)

    const updatedSegs = updateSegmentsBatchOp(
      batchEdited.segments,
      batchEdited.segments.map((s) => s.id),
      { transportMode: 'train', durationSec: 3.6, speedMultiplier: 2.0 }
    )
    expect(updatedSegs.every((s) => s.transportMode === 'train')).toBe(true)
    expect(updatedSegs.every((s) => s.durationSec === 3.6)).toBe(true)
    expect(updatedSegs.every((s) => s.speedMultiplier === 2.0)).toBe(true)

    const afterBatchDelete = deleteNodesBatchOp(
      resetResult.nodes,
      updatedSegs,
      batchEdited.photos,
      targetNodeIds
    )
    expect(afterBatchDelete.nodes).toHaveLength(1)
    expect(afterBatchDelete.segments).toHaveLength(0)
    expect(afterBatchDelete.photos['p1']).toBeUndefined()
    expect(afterBatchDelete.photos['p2']).toBeUndefined()
    expect(afterBatchDelete.photos['p3']).toBeDefined()
  })

  it('preserves resolved and custom place names across reclusterAllPhotos and flags unnamed clusters', () => {
    const p1 = makePhoto({
      id: 'p1',
      capturedAt: '2026-05-01T09:00:00.000Z',
      gps: { lat: 35.7148, lng: 139.7967 }
    })
    const p2 = makePhoto({
      id: 'p2',
      capturedAt: '2026-05-01T09:10:00.000Z',
      gps: { lat: 35.7155, lng: 139.7975 } // ~105m away
    })
    const p3 = makePhoto({
      id: 'p3',
      capturedAt: '2026-05-01T14:00:00.000Z',
      gps: { lat: 35.658, lng: 139.7016 }
    })
    const photos = { p1, p2, p3 }

    const initial = clusterPhotosIntoNodes([p1, p2, p3], {
      radiusMeters: 200,
      maxGapMinutes: 60
    })
    expect(initial).toHaveLength(2)

    // Give first cluster a custom place name; leave second cluster with raw coordinate
    initial[0] = {
      ...initial[0],
      placeName: '淺草寺雷門',
      country: '日本',
      city: '東京',
      isCustomPlaceName: true
    }

    // Recluster with smaller radius so p1 and p2 split into 2 nodes
    const splitResult = reclusterAllPhotos(initial, [], photos, {
      radiusMeters: 30,
      maxGapMinutes: 60
    })
    expect(splitResult.nodes).toHaveLength(3)
    expect(splitResult.nodes[0].placeName).toBe('淺草寺雷門')
    expect(splitResult.nodes[0].isCustomPlaceName).toBe(true)
    expect(splitResult.nodes[1].placeName).toBe('淺草寺雷門')
    expect(splitResult.nodes[1].isCustomPlaceName).toBe(true)
    expect(splitResult.nodesNeedingGeocode).toEqual([splitResult.nodes[2].id])

    // Reverse-geocode name (non-custom) is also preserved on merge
    const mergeSource = [...splitResult.nodes]
    mergeSource[0] = {
      ...mergeSource[0],
      placeName: '東京 · 淺草',
      country: '日本',
      city: '東京',
      isCustomPlaceName: false
    }
    mergeSource[1] = {
      ...mergeSource[1],
      placeName: '東京 · 仲見世通',
      country: '日本',
      city: '東京',
      isCustomPlaceName: false
    }
    mergeSource[2] = {
      ...mergeSource[2],
      placeName: '東京 · 澀谷',
      country: '日本',
      city: '東京',
      isCustomPlaceName: false
    }

    const merged = reclusterAllPhotos(mergeSource, [], photos, {
      radiusMeters: 200,
      maxGapMinutes: 60
    })
    expect(merged.nodes).toHaveLength(2)
    expect(merged.nodes[0].placeName).toBe('東京 · 淺草')
    expect(merged.nodes[0].isCustomPlaceName).toBe(false)
    expect(merged.nodes[1].placeName).toBe('東京 · 澀谷')
    expect(merged.nodesNeedingGeocode).toEqual([])
  })
})
