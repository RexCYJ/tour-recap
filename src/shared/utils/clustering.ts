import { TRANSPORT_MODES } from '../constants/transport'
import type {
  GeoPoint,
  PhotoItem,
  RouteSegment,
  TimelineNode,
  TransportMode
} from '../types/project'
import {
  computeCentroid,
  computeClusterRadiusMeters,
  formatCoordinate,
  haversineMeters
} from './geo'
import { computeDefaultDwellSec } from './timelineDuration'

export interface ClusteringOptions {
  radiusMeters: number
  maxGapMinutes: number
}

function parseTimeMs(iso: string): number {
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : 0
}

function comparePhotosChronologically(a: PhotoItem, b: PhotoItem): number {
  const diff = parseTimeMs(a.capturedAt) - parseTimeMs(b.capturedAt)
  if (diff !== 0) return diff
  const nameCmp = a.fileName.localeCompare(b.fileName)
  if (nameCmp !== 0) return nameCmp
  return a.id.localeCompare(b.id)
}

export function suggestTransportMode(from: GeoPoint, to: GeoPoint): TransportMode {
  const meters = haversineMeters(from, to)
  const km = meters / 1000
  if (km >= 500) return 'plane'
  if (km >= 80) return 'train'
  if (km >= 3) return 'car'
  return 'walk'
}

export function reconcileSegments(
  nodes: TimelineNode[],
  existingSegments: RouteSegment[]
): RouteSegment[] {
  if (nodes.length < 2) return []

  const existingByPair = new Map<string, RouteSegment>()
  for (const seg of existingSegments) {
    existingByPair.set(`${seg.fromNodeId}->${seg.toNodeId}`, seg)
  }

  const nextSegments: RouteSegment[] = []
  for (let i = 0; i < nodes.length - 1; i++) {
    const fromNode = nodes[i]
    const toNode = nodes[i + 1]
    const pairKey = `${fromNode.id}->${toNode.id}`
    const prev = existingByPair.get(pairKey)

    if (prev) {
      nextSegments.push(prev)
    } else {
      const mode = suggestTransportMode(fromNode.coordinate, toNode.coordinate)
      nextSegments.push({
        id: crypto.randomUUID(),
        fromNodeId: fromNode.id,
        toNodeId: toNode.id,
        transportMode: mode,
        durationSec: TRANSPORT_MODES[mode].defaultDurationSec,
        speedMultiplier: 1.0
      })
    }
  }

  return nextSegments
}

export function sortNodesChronologically(nodes: TimelineNode[]): TimelineNode[] {
  return [...nodes].sort((a, b) => {
    const diff = parseTimeMs(a.timestamp) - parseTimeMs(b.timestamp)
    if (diff !== 0) return diff
    return a.id.localeCompare(b.id)
  })
}

function buildClusterNode(photos: PhotoItem[]): TimelineNode {
  const sorted = [...photos].sort(comparePhotosChronologically)
  const points = sorted
    .map((p) => p.gps)
    .filter((gps): gps is GeoPoint => gps !== null)
  const centroid = computeCentroid(points)
  const visibleCount = sorted.filter((p) => !p.hidden).length

  return {
    id: crypto.randomUUID(),
    type: 'photo-cluster',
    timestamp: sorted[0].capturedAt,
    coordinate: centroid,
    placeName: formatCoordinate(centroid),
    isCustomPlaceName: false,
    photoIds: sorted.map((p) => p.id),
    dwellDurationSec: computeDefaultDwellSec(visibleCount),
    clusterRadiusMeters: computeClusterRadiusMeters(centroid, points)
  }
}

export function clusterPhotosIntoNodes(
  locatedPhotos: PhotoItem[],
  options: ClusteringOptions
): TimelineNode[] {
  const validPhotos = locatedPhotos
    .filter((p) => p.gps !== null)
    .sort(comparePhotosChronologically)

  if (validPhotos.length === 0) return []

  const maxGapMs = Math.max(0, options.maxGapMinutes) * 60_000
  const maxRadius = Math.max(0, options.radiusMeters)

  const clusters: PhotoItem[][] = []
  let currentGroup: PhotoItem[] = [validPhotos[0]]
  let currentPoints: GeoPoint[] = [validPhotos[0].gps!]
  let currentCentroid = computeCentroid(currentPoints)

  for (let i = 1; i < validPhotos.length; i++) {
    const photo = validPhotos[i]
    const prevPhoto = currentGroup[currentGroup.length - 1]
    const timeGapMs = parseTimeMs(photo.capturedAt) - parseTimeMs(prevPhoto.capturedAt)
    const distMeters = haversineMeters(currentCentroid, photo.gps!)

    if (timeGapMs <= maxGapMs && distMeters <= maxRadius) {
      currentGroup.push(photo)
      currentPoints.push(photo.gps!)
      currentCentroid = computeCentroid(currentPoints)
    } else {
      clusters.push(currentGroup)
      currentGroup = [photo]
      currentPoints = [photo.gps!]
      currentCentroid = computeCentroid(currentPoints)
    }
  }

  clusters.push(currentGroup)
  return clusters.map(buildClusterNode)
}

export function mergeLocatedPhotosIntoTimeline(
  existingNodes: TimelineNode[],
  existingSegments: RouteSegment[],
  allPhotos: Record<string, PhotoItem>,
  newPhotoIds: string[],
  options: ClusteringOptions
): { nodes: TimelineNode[]; segments: RouteSegment[]; affectedNodeIds: string[] } {
  const assignedPhotoIds = new Set<string>()
  for (const node of existingNodes) {
    for (const pid of node.photoIds) {
      assignedPhotoIds.add(pid)
    }
  }

  const candidatePhotos = newPhotoIds
    .filter((id) => !assignedPhotoIds.has(id))
    .map((id) => allPhotos[id])
    .filter((p): p is PhotoItem => Boolean(p && p.gps !== null))
    .sort(comparePhotosChronologically)

  if (candidatePhotos.length === 0) {
    return {
      nodes: existingNodes,
      segments: existingSegments,
      affectedNodeIds: []
    }
  }

  const maxGapMs = Math.max(0, options.maxGapMinutes) * 60_000
  const maxRadius = Math.max(0, options.radiusMeters)

  const workingNodes = existingNodes.map((node) => ({
    ...node,
    photoIds: [...node.photoIds]
  }))
  const modifiedNodeIds = new Set<string>()
  const unmatchedPhotos: PhotoItem[] = []

  for (const photo of candidatePhotos) {
    const photoMs = parseTimeMs(photo.capturedAt)
    let bestNode: TimelineNode | null = null
    let bestDistance = Infinity

    for (const node of workingNodes) {
      if (node.type !== 'photo-cluster') continue

      const dist = haversineMeters(node.coordinate, photo.gps!)
      if (dist > maxRadius) continue

      const nodePhotoTimes = node.photoIds
        .map((pid) => allPhotos[pid])
        .filter((p): p is PhotoItem => Boolean(p))
        .map((p) => parseTimeMs(p.capturedAt))

      const minMs = nodePhotoTimes.length > 0 ? Math.min(...nodePhotoTimes) : parseTimeMs(node.timestamp)
      const maxMs = nodePhotoTimes.length > 0 ? Math.max(...nodePhotoTimes) : parseTimeMs(node.timestamp)

      const gapMs =
        photoMs < minMs ? minMs - photoMs : photoMs > maxMs ? photoMs - maxMs : 0

      if (gapMs <= maxGapMs && dist < bestDistance) {
        bestDistance = dist
        bestNode = node
      }
    }

    if (bestNode) {
      bestNode.photoIds.push(photo.id)
      modifiedNodeIds.add(bestNode.id)
    } else {
      unmatchedPhotos.push(photo)
    }
  }

  for (const node of workingNodes) {
    if (!modifiedNodeIds.has(node.id)) continue
    const nodePhotos = node.photoIds
      .map((pid) => allPhotos[pid])
      .filter((p): p is PhotoItem => Boolean(p))
      .sort(comparePhotosChronologically)

    if (nodePhotos.length > 0) {
      const points = nodePhotos
        .map((p) => p.gps)
        .filter((gps): gps is GeoPoint => gps !== null)
      const centroid = points.length > 0 ? computeCentroid(points) : node.coordinate
      const visibleCount = nodePhotos.filter((p) => !p.hidden).length

      node.photoIds = nodePhotos.map((p) => p.id)
      node.timestamp = nodePhotos[0].capturedAt
      node.coordinate = centroid
      node.clusterRadiusMeters = computeClusterRadiusMeters(centroid, points)
      node.dwellDurationSec = computeDefaultDwellSec(visibleCount)
    }
  }

  const newClusterNodes = clusterPhotosIntoNodes(unmatchedPhotos, options)
  const affectedNodeIds = newClusterNodes.map((n) => n.id)
  const mergedNodes = sortNodesChronologically([...workingNodes, ...newClusterNodes])
  const reconciledSegments = reconcileSegments(mergedNodes, existingSegments)

  return {
    nodes: mergedNodes,
    segments: reconciledSegments,
    affectedNodeIds
  }
}

function hasResolvedPlaceName(node: TimelineNode): boolean {
  if (node.isCustomPlaceName) return true
  if (node.country || node.city) return true
  const trimmed = node.placeName.trim()
  if (!trimmed) return false
  return trimmed !== formatCoordinate(node.coordinate)
}

export function reclusterAllPhotos(
  existingNodes: TimelineNode[],
  existingSegments: RouteSegment[],
  allPhotos: Record<string, PhotoItem>,
  options: ClusteringOptions
): { nodes: TimelineNode[]; segments: RouteSegment[]; nodesNeedingGeocode: string[] } {
  const waypoints = existingNodes.filter((n) => n.type === 'waypoint')
  const locatedPhotos = Object.values(allPhotos).filter((p) => p.gps !== null)
  const photoClusters = clusterPhotosIntoNodes(locatedPhotos, options)

  // Map each photoId to its previous named photo-cluster node so re-grouping preserves place names
  const prevNodeByPhotoId = new Map<string, TimelineNode>()
  for (const node of existingNodes) {
    if (node.type !== 'photo-cluster') continue
    if (!hasResolvedPlaceName(node)) continue
    for (const pid of node.photoIds) {
      prevNodeByPhotoId.set(pid, node)
    }
  }

  const nodesNeedingGeocode: string[] = []
  const restoredClusters = photoClusters.map((cluster) => {
    const counts = new Map<string, { node: TimelineNode; count: number }>()
    let bestCustom: { node: TimelineNode; count: number } | null = null
    let bestAny: { node: TimelineNode; count: number } | null = null

    for (const pid of cluster.photoIds) {
      const prev = prevNodeByPhotoId.get(pid)
      if (!prev) continue
      const existingEntry = counts.get(prev.id)
      const entry = existingEntry
        ? { node: prev, count: existingEntry.count + 1 }
        : { node: prev, count: 1 }
      counts.set(prev.id, entry)

      if (prev.isCustomPlaceName) {
        if (!bestCustom || entry.count > bestCustom.count) {
          bestCustom = entry
        }
      }
      if (!bestAny || entry.count > bestAny.count) {
        bestAny = entry
      }
    }

    const chosen = bestCustom?.node ?? bestAny?.node ?? null
    if (chosen) {
      return {
        ...cluster,
        placeName: chosen.placeName,
        country: chosen.country,
        city: chosen.city,
        isCustomPlaceName: chosen.isCustomPlaceName
      }
    }

    nodesNeedingGeocode.push(cluster.id)
    return cluster
  })

  const mergedNodes = sortNodesChronologically([...waypoints, ...restoredClusters])
  const reconciledSegments = reconcileSegments(mergedNodes, existingSegments)

  return {
    nodes: mergedNodes,
    segments: reconciledSegments,
    nodesNeedingGeocode
  }
}
