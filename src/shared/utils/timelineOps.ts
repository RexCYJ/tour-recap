import type {
  GeoPoint,
  PhotoItem,
  RouteSegment,
  TimelineNode,
  TransportMode
} from '../types/project'
import {
  reconcileSegments,
  sortNodesChronologically
} from './clustering'
import {
  computeCentroid,
  computeClusterRadiusMeters,
  formatCoordinate
} from './geo'
import { computeDefaultDwellSec } from './timelineDuration'

export function reorderPhotoInNode(
  nodes: TimelineNode[],
  nodeId: string,
  fromIndex: number,
  toIndex: number
): TimelineNode[] {
  return nodes.map((node) => {
    if (node.id !== nodeId) return node
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= node.photoIds.length ||
      toIndex >= node.photoIds.length ||
      fromIndex === toIndex
    ) {
      return node
    }
    const nextPhotoIds = [...node.photoIds]
    const [moved] = nextPhotoIds.splice(fromIndex, 1)
    nextPhotoIds.splice(toIndex, 0, moved)
    return {
      ...node,
      photoIds: nextPhotoIds
    }
  })
}

export function extractPhotoFromNode(
  nodes: TimelineNode[],
  segments: RouteSegment[],
  photos: Record<string, PhotoItem>,
  nodeId: string,
  photoId: string
): { nodes: TimelineNode[]; segments: RouteSegment[]; newNodeId: string | null } {
  const sourceNode = nodes.find((n) => n.id === nodeId)
  const targetPhoto = photos[photoId]
  if (
    !sourceNode ||
    !targetPhoto ||
    sourceNode.photoIds.length <= 1 ||
    !sourceNode.photoIds.includes(photoId)
  ) {
    return { nodes, segments, newNodeId: null }
  }

  const remainingIds = sourceNode.photoIds.filter((id) => id !== photoId)
  const remainingPhotos = remainingIds
    .map((id) => photos[id])
    .filter((p): p is PhotoItem => Boolean(p))
  const remainingPoints = remainingPhotos
    .map((p) => p.gps)
    .filter((gps): gps is GeoPoint => gps !== null)
  const remainingCentroid =
    remainingPoints.length > 0 ? computeCentroid(remainingPoints) : sourceNode.coordinate
  const remainingVisible = remainingPhotos.filter((p) => !p.hidden).length

  const updatedSourceNode: TimelineNode = {
    ...sourceNode,
    photoIds: remainingIds,
    coordinate: remainingCentroid,
    clusterRadiusMeters: computeClusterRadiusMeters(remainingCentroid, remainingPoints),
    dwellDurationSec: computeDefaultDwellSec(remainingVisible)
  }

  const newCoord = targetPhoto.gps ?? sourceNode.coordinate
  const newNodeId = crypto.randomUUID()
  const newNode: TimelineNode = {
    id: newNodeId,
    type: 'photo-cluster',
    timestamp: targetPhoto.capturedAt,
    coordinate: newCoord,
    placeName: sourceNode.placeName || formatCoordinate(newCoord),
    country: sourceNode.country,
    city: sourceNode.city,
    isCustomPlaceName: sourceNode.isCustomPlaceName,
    photoIds: [photoId],
    dwellDurationSec: computeDefaultDwellSec(targetPhoto.hidden ? 0 : 1),
    clusterRadiusMeters: 0
  }

  const nextNodes = sortNodesChronologically(
    nodes.map((n) => (n.id === nodeId ? updatedSourceNode : n)).concat(newNode)
  )
  const nextSegments = reconcileSegments(nextNodes, segments)

  return {
    nodes: nextNodes,
    segments: nextSegments,
    newNodeId
  }
}

export function addWaypointNode(
  nodes: TimelineNode[],
  segments: RouteSegment[],
  params: {
    coordinate: GeoPoint
    timestamp: string
    placeName?: string
    isCustomPlaceName?: boolean
    country?: string
    city?: string
  }
): { nodes: TimelineNode[]; segments: RouteSegment[]; newNodeId: string } {
  const newNodeId = crypto.randomUUID()
  const trimmedName = params.placeName?.trim()
  const waypoint: TimelineNode = {
    id: newNodeId,
    type: 'waypoint',
    timestamp: params.timestamp,
    coordinate: params.coordinate,
    placeName: trimmedName || formatCoordinate(params.coordinate),
    country: params.country,
    city: params.city,
    isCustomPlaceName: Boolean(params.isCustomPlaceName ?? trimmedName),
    photoIds: [],
    dwellDurationSec: computeDefaultDwellSec(0),
    clusterRadiusMeters: 0
  }

  const nextNodes = sortNodesChronologically([...nodes, waypoint])
  const nextSegments = reconcileSegments(nextNodes, segments)

  return {
    nodes: nextNodes,
    segments: nextSegments,
    newNodeId
  }
}

export function deleteTimelineNode(
  nodes: TimelineNode[],
  segments: RouteSegment[],
  photos: Record<string, PhotoItem>,
  nodeId: string
): { nodes: TimelineNode[]; segments: RouteSegment[]; photos: Record<string, PhotoItem> } {
  const target = nodes.find((n) => n.id === nodeId)
  if (!target) {
    return { nodes, segments, photos }
  }

  const nextPhotos = { ...photos }
  if (target.type === 'photo-cluster') {
    for (const pid of target.photoIds) {
      delete nextPhotos[pid]
    }
  }

  const nextNodes = nodes.filter((n) => n.id !== nodeId)
  const nextSegments = reconcileSegments(nextNodes, segments)

  return {
    nodes: nextNodes,
    segments: nextSegments,
    photos: nextPhotos
  }
}

export function getOriginalNodeCoordinate(
  node: TimelineNode,
  photos: Record<string, PhotoItem>
): GeoPoint | null {
  if (node.type !== 'photo-cluster') {
    return null
  }
  const nodePhotos = node.photoIds
    .map((id) => photos[id])
    .filter((p): p is PhotoItem => Boolean(p))

  const exifPoints = nodePhotos
    .filter((p) => p.gps !== null && p.gpsSource === 'exif')
    .map((p) => p.gps!)
  if (exifPoints.length > 0) {
    return computeCentroid(exifPoints)
  }

  const anyPoints = nodePhotos
    .filter((p) => p.gps !== null)
    .map((p) => p.gps!)
  if (anyPoints.length > 0) {
    return computeCentroid(anyPoints)
  }

  return null
}

export function isoToLocalDateTimeInput(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  const pad = (n: number): string => String(n).padStart(2, '0')
  const yyyy = date.getFullYear()
  const mm = pad(date.getMonth() + 1)
  const dd = pad(date.getDate())
  const hh = pad(date.getHours())
  const min = pad(date.getMinutes())
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`
}

export function localDateTimeInputToIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return date.toISOString()
}

export interface BatchNodePatch {
  placeName?: string
  timestamp?: string
  dwellDurationSec?: number
  coordinate?: GeoPoint
  photosHidden?: boolean
}

export function updateNodesBatchOp(
  nodes: TimelineNode[],
  segments: RouteSegment[],
  photos: Record<string, PhotoItem>,
  nodeIds: string[],
  patch: BatchNodePatch
): { nodes: TimelineNode[]; segments: RouteSegment[]; photos: Record<string, PhotoItem> } {
  const targetSet = new Set(nodeIds)
  if (targetSet.size === 0) {
    return { nodes, segments, photos }
  }

  let nextPhotos = photos
  if (patch.photosHidden !== undefined || patch.timestamp !== undefined) {
    nextPhotos = { ...photos }
  }

  const updatedNodes = nodes.map((node) => {
    if (!targetSet.has(node.id)) return node

    let nextNode: TimelineNode = { ...node }

    if (patch.placeName !== undefined) {
      const trimmed = patch.placeName.trim()
      if (trimmed) {
        nextNode.placeName = trimmed
        nextNode.isCustomPlaceName = true
      }
    }

    if (patch.coordinate !== undefined) {
      nextNode.coordinate = patch.coordinate
    }

    if (patch.photosHidden !== undefined && nextNode.type === 'photo-cluster') {
      for (const pid of nextNode.photoIds) {
        const photo = nextPhotos[pid]
        if (photo) {
          nextPhotos[pid] = { ...photo, hidden: patch.photosHidden }
        }
      }
      if (patch.dwellDurationSec === undefined) {
        const visibleCount = nextNode.photoIds.filter((id) => !nextPhotos[id]?.hidden).length
        nextNode.dwellDurationSec = computeDefaultDwellSec(visibleCount)
      }
    }

    if (patch.dwellDurationSec !== undefined) {
      nextNode.dwellDurationSec = Number(
        Math.max(0.5, Math.min(30, patch.dwellDurationSec)).toFixed(1)
      )
    }

    if (patch.timestamp !== undefined) {
      nextNode.timestamp = patch.timestamp
      if (nextNode.type === 'photo-cluster' && nextNode.photoIds.length === 1) {
        const singlePhoto = nextPhotos[nextNode.photoIds[0]]
        if (singlePhoto) {
          nextPhotos[singlePhoto.id] = {
            ...singlePhoto,
            capturedAt: patch.timestamp,
            timeSource: 'manual'
          }
        }
      }
    }

    return nextNode
  })

  const sortedNodes =
    patch.timestamp !== undefined ? sortNodesChronologically(updatedNodes) : updatedNodes
  const nextSegments =
    patch.timestamp !== undefined ? reconcileSegments(sortedNodes, segments) : segments

  return {
    nodes: sortedNodes,
    segments: nextSegments,
    photos: nextPhotos
  }
}

export function resetNodesCoordinateBatchOp(
  nodes: TimelineNode[],
  photos: Record<string, PhotoItem>,
  nodeIds: string[]
): { nodes: TimelineNode[]; restoredNodeIds: string[] } {
  const targetSet = new Set(nodeIds)
  if (targetSet.size === 0) {
    return { nodes, restoredNodeIds: [] }
  }

  const restoredNodeIds: string[] = []
  const nextNodes = nodes.map((node) => {
    if (!targetSet.has(node.id)) return node
    const originalCoord = getOriginalNodeCoordinate(node, photos)
    if (!originalCoord) return node

    const points = node.photoIds
      .map((id) => photos[id]?.gps)
      .filter((gps): gps is GeoPoint => gps !== null && gps !== undefined)
    const clusterRadiusMeters = computeClusterRadiusMeters(originalCoord, points)
    restoredNodeIds.push(node.id)

    return {
      ...node,
      coordinate: originalCoord,
      clusterRadiusMeters
    }
  })

  return {
    nodes: nextNodes,
    restoredNodeIds
  }
}

export function deleteNodesBatchOp(
  nodes: TimelineNode[],
  segments: RouteSegment[],
  photos: Record<string, PhotoItem>,
  nodeIds: string[]
): { nodes: TimelineNode[]; segments: RouteSegment[]; photos: Record<string, PhotoItem> } {
  const targetSet = new Set(nodeIds)
  if (targetSet.size === 0) {
    return { nodes, segments, photos }
  }

  const nextPhotos = { ...photos }
  for (const node of nodes) {
    if (targetSet.has(node.id) && node.type === 'photo-cluster') {
      for (const pid of node.photoIds) {
        delete nextPhotos[pid]
      }
    }
  }

  const nextNodes = nodes.filter((n) => !targetSet.has(n.id))
  const nextSegments = reconcileSegments(nextNodes, segments)

  return {
    nodes: nextNodes,
    segments: nextSegments,
    photos: nextPhotos
  }
}

export function updateSegmentsBatchOp(
  segments: RouteSegment[],
  segmentIds: string[],
  patch: Partial<Pick<RouteSegment, 'transportMode' | 'durationSec' | 'speedMultiplier'>>
): RouteSegment[] {
  const targetSet = new Set(segmentIds)
  if (targetSet.size === 0) return segments

  const clampedDuration =
    patch.durationSec !== undefined
      ? Number(Math.max(0.5, Math.min(30, patch.durationSec)).toFixed(1))
      : undefined
  const clampedSpeed =
    patch.speedMultiplier !== undefined
      ? Number(Math.max(0.25, Math.min(4.0, patch.speedMultiplier)).toFixed(2))
      : undefined
  const nextMode: TransportMode | undefined = patch.transportMode

  return segments.map((seg) => {
    if (!targetSet.has(seg.id)) return seg
    return {
      ...seg,
      transportMode: nextMode ?? seg.transportMode,
      durationSec: clampedDuration ?? seg.durationSec,
      speedMultiplier: clampedSpeed ?? seg.speedMultiplier
    }
  })
}
