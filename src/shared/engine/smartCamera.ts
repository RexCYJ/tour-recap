import type { GeoPoint, PhotoItem, ProjectionMode, TimelineNode } from '../types/project'
import type { ViewportSize } from '../types/timeline'
import { normalizeLongitude } from '../utils/geo'
import {
  clamp,
  computeGreatCircleDistanceKm,
  easeInOutCubic,
  mercatorY,
  shortestDeltaLngDeg,
  slerpPoint,
  toUnitVector
} from './sphericalMath'

export const WORLD_TILE_PX = 512
export const DEFAULT_STOP_ZOOM = 13.5
export const MIN_STOP_ZOOM = 10.5
export const MAX_STOP_ZOOM = 15.5
export const DWELL_ZOOM_PUSH = 0.12
export const SAFE_MARGIN_RATIO = 0.22
export const OVERVIEW_SAFE_MARGIN_RATIO = 0.18
export const GLOBE_OVERVIEW_MAX_CAP_DEG = 52
export const GLOBE_FOCUS_CAP_RADIUS_DEG = 42
export const GLOBE_MIN_ZOOM = 1.6
export const MERCATOR_MIN_ZOOM = 1.0
export const OVERVIEW_REF_AREA = 1280 * 720
export const PORTRAIT_MERCATOR_MIN_REF_ZOOM = MERCATOR_MIN_ZOOM + 0.35
export const ANTI_BOUNCE_MIN_DIST_KM = 2.0
export const ANTI_BOUNCE_MIN_DIP = 0.8

export interface TravelZoomProfile {
  distanceKm: number
  zStart: number
  zEnd: number
  zMid: number
  deltaZoomDip: number
}

/**
 * Computes the arrival dwell zoom for a node based on its cluster radius.
 * Defaults to 13.5 when radius <= 0, clamped within [10.5, 15.5 - DWELL_ZOOM_PUSH].
 */
export function computeNodeStopZoom(clusterRadiusMeters: number): number {
  if (!Number.isFinite(clusterRadiusMeters) || clusterRadiusMeters <= 0) {
    return DEFAULT_STOP_ZOOM
  }
  const adjusted = DEFAULT_STOP_ZOOM - Math.log2(Math.max(clusterRadiusMeters, 25) / 150) * 0.6
  return clamp(adjusted, MIN_STOP_ZOOM, MAX_STOP_ZOOM - DWELL_ZOOM_PUSH)
}

export function computeDwellEndZoom(stopZoom: number): number {
  return Math.min(MAX_STOP_ZOOM, stopZoom + DWELL_ZOOM_PUSH)
}

export function evaluateDwellZoom(stopZoom: number, u: number): number {
  const t = clamp(u, 0, 1)
  return stopZoom + (computeDwellEndZoom(stopZoom) - stopZoom) * t
}

/**
 * Continuous pitch curve: 0 deg at zoom <= 5, 30 deg at zoom >= 12, linear in between.
 */
export function computeCameraPitch(zoom: number): number {
  if (zoom <= 5) return 0
  if (zoom >= 12) return 30
  return ((zoom - 5) / 7) * 30
}

/**
 * Computes the Anti-Bounce Smart Zoom curve profile between two stops for a given viewport.
 */
export function computeTravelZoomProfile(params: {
  from: GeoPoint
  to: GeoPoint
  zStart: number
  zEnd: number
  viewport: ViewportSize
  projection: ProjectionMode
}): TravelZoomProfile {
  const { from, to, zStart, zEnd, viewport, projection } = params

  const W = Math.max(64, viewport.width)
  const H = Math.max(64, viewport.height)
  const effectiveFactor = 1 - SAFE_MARGIN_RATIO * 2 // 0.56
  const wEff = effectiveFactor * W
  const hEff = effectiveFactor * H

  const deltaLng = shortestDeltaLngDeg(from.lng, to.lng)
  const deltaY = Math.abs(mercatorY(to.lat) - mercatorY(from.lat))

  const zLng = Math.log2((wEff * 360) / (WORLD_TILE_PX * Math.max(deltaLng, 1e-5)))
  const zLat = Math.log2(hEff / (WORLD_TILE_PX * Math.max(deltaY, 1e-6)))

  const zMin = projection === 'globe' ? GLOBE_MIN_ZOOM : MERCATOR_MIN_ZOOM
  const endpointMin = Math.min(zStart, zEnd)
  const zMid = clamp(Math.min(zLng, zLat), Math.min(zMin, endpointMin), endpointMin)

  const distanceKm = computeGreatCircleDistanceKm(from, to)
  const rawDip = Math.max(0, (zStart + zEnd) / 2 - zMid)

  const deltaZoomDip =
    distanceKm < ANTI_BOUNCE_MIN_DIST_KM || rawDip < ANTI_BOUNCE_MIN_DIP ? 0 : rawDip

  return {
    distanceKm,
    zStart,
    zEnd,
    zMid,
    deltaZoomDip
  }
}

export function evaluateTravelZoom(profile: TravelZoomProfile, u: number): number {
  const t = clamp(u, 0, 1)
  const s = easeInOutCubic(t)
  return (
    (1 - s) * profile.zStart +
    s * profile.zEnd -
    profile.deltaZoomDip * Math.pow(Math.sin(Math.PI * t), 1.5)
  )
}

export interface OverviewCameraTarget {
  center: [number, number]
  zoom: number
  pitch: number
  focusedNodeIndices: number[]
  focusedNodeCount: number
  totalNodeCount: number
  usedDenseFocus: boolean
}

const RAD_TO_DEG = 180 / Math.PI

function normalizeVec3(v: [number, number, number]): [number, number, number] | null {
  const len = Math.hypot(v[0], v[1], v[2])
  if (!Number.isFinite(len) || len < 1e-6) return null
  return [v[0] / len, v[1] / len, v[2] / len]
}

function angularDistDeg(a: [number, number, number], b: [number, number, number]): number {
  const dot = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)
  return Math.acos(dot) * RAD_TO_DEG
}

function inverseMercatorLat(y: number): number {
  const clampedY = clamp(y, 0.001, 0.999)
  return (2 * Math.atan(Math.exp(Math.PI * (1 - 2 * clampedY))) - Math.PI / 2) * RAD_TO_DEG
}

function countVisiblePhotosInNode(node: TimelineNode, photos: Record<string, PhotoItem>): number {
  let count = 0
  for (const id of node.photoIds) {
    const p = photos[id]
    if (p && !p.hidden) count += 1
  }
  return count
}

function computeEnclosingCapRadiusDeg(vectors: [number, number, number][]): {
  center: [number, number, number] | null
  radiusDeg: number
} {
  if (vectors.length === 0) return { center: null, radiusDeg: 0 }
  if (vectors.length === 1) return { center: vectors[0], radiusDeg: 0 }

  let sx = 0
  let sy = 0
  let sz = 0
  for (const v of vectors) {
    sx += v[0]
    sy += v[1]
    sz += v[2]
  }

  let center = normalizeVec3([sx, sy, sz])
  if (!center) {
    return { center: null, radiusDeg: 180 }
  }

  // Deterministic minimax refinement toward the farthest point
  for (let iter = 0; iter < 14; iter++) {
    let farthestIdx = 0
    let maxDist = -1
    for (let i = 0; i < vectors.length; i++) {
      const d = angularDistDeg(center, vectors[i])
      if (d > maxDist) {
        maxDist = d
        farthestIdx = i
      }
    }
    if (maxDist <= 1e-4) break
    const step = 0.5 / (iter + 1)
    const f = vectors[farthestIdx]
    const next = normalizeVec3([
      center[0] + (f[0] - center[0]) * step,
      center[1] + (f[1] - center[1]) * step,
      center[2] + (f[2] - center[2]) * step
    ])
    if (next) center = next
  }

  let radiusDeg = 0
  for (const v of vectors) {
    const d = angularDistDeg(center, v)
    if (d > radiusDeg) radiusDeg = d
  }

  return { center, radiusDeg }
}

interface OverviewBounds {
  deltaLng: number
  centerLng: number
  deltaY: number
  centerLat: number
}

function computeBoundsForIndices(nodes: TimelineNode[], focusIndices: number[]): OverviewBounds {
  const focusSet = new Set(focusIndices)

  // Sample great-circle arcs between consecutive focused nodes so high-latitude arcs stay in frame
  const pointsToFrame: GeoPoint[] = focusIndices.map((idx) => nodes[idx].coordinate)
  for (let i = 0; i < nodes.length - 1; i++) {
    if (focusSet.has(i) && focusSet.has(i + 1)) {
      const from = nodes[i].coordinate
      const to = nodes[i + 1].coordinate
      for (let k = 1; k <= 11; k++) {
        pointsToFrame.push(slerpPoint(from, to, k / 12))
      }
    }
  }

  // Antimeridian-aware minimal longitude span
  const sortedLngs = pointsToFrame.map((p) => normalizeLongitude(p.lng)).sort((a, b) => a - b)
  let maxGap = -1
  let gapEnd = sortedLngs[0]
  for (let i = 0; i < sortedLngs.length - 1; i++) {
    const gap = sortedLngs[i + 1] - sortedLngs[i]
    if (gap > maxGap) {
      maxGap = gap
      gapEnd = sortedLngs[i + 1]
    }
  }
  const wrapGap = sortedLngs[0] + 360 - sortedLngs[sortedLngs.length - 1]
  if (wrapGap > maxGap) {
    maxGap = wrapGap
    gapEnd = sortedLngs[0]
  }

  const deltaLng = clamp(360 - maxGap, 0, 360)
  const centerLng = normalizeLongitude(gapEnd + deltaLng / 2)

  // Web Mercator latitude bounds
  let yMin = Infinity
  let yMax = -Infinity
  for (const pt of pointsToFrame) {
    const y = mercatorY(pt.lat)
    if (y < yMin) yMin = y
    if (y > yMax) yMax = y
  }
  const deltaY = Math.max(0, yMax - yMin)
  const centerLat = inverseMercatorLat((yMin + yMax) / 2)

  return { deltaLng, centerLng, deltaY, centerLat }
}

function computeRawOverviewZoom(
  bounds: OverviewBounds,
  capRadiusDeg: number,
  width: number,
  height: number,
  projection: ProjectionMode
): number {
  const effectiveFactor = 1 - OVERVIEW_SAFE_MARGIN_RATIO * 2 // 0.64
  const wEff = effectiveFactor * width
  const hEff = effectiveFactor * height

  const zLng = Math.log2((wEff * 360) / (WORLD_TILE_PX * Math.max(bounds.deltaLng, 1e-5)))
  const zLat = Math.log2(hEff / (WORLD_TILE_PX * Math.max(bounds.deltaY, 1e-6)))
  let rawZoom = Math.min(zLng, zLat)

  if (projection === 'globe') {
    const spreadMetric = Math.max(bounds.deltaLng, capRadiusDeg * 2)
    const penalty = clamp((spreadMetric - 10) / 25, 0, 1) * 0.35
    rawZoom -= penalty
  }

  return rawZoom
}

/**
 * Computes the deterministic finale overview camera framing all markers and routes.
 * In 3D globe mode or narrow portrait viewports (height > width) where all markers
 * cannot fit cleanly within the viewport, automatically focuses on the densest region
 * containing the most markers. Uses a constant-area reference viewport matching the
 * target aspect ratio so preview and 4K export always make the same focus decision.
 */
export function computeOverviewCameraTarget(params: {
  nodes: TimelineNode[]
  photos: Record<string, PhotoItem>
  viewport: ViewportSize
  projection: ProjectionMode
  maxZoomCap?: number
}): OverviewCameraTarget {
  const { nodes, photos, viewport, projection, maxZoomCap } = params
  const zMin = projection === 'globe' ? GLOBE_MIN_ZOOM : MERCATOR_MIN_ZOOM
  const zMax = Math.max(zMin, maxZoomCap ?? 13.0)

  if (nodes.length === 0) {
    return {
      center: [121.5654, 25.033],
      zoom: clamp(2.4, zMin, zMax),
      pitch: 0,
      focusedNodeIndices: [],
      focusedNodeCount: 0,
      totalNodeCount: 0,
      usedDenseFocus: false
    }
  }

  if (nodes.length === 1) {
    const only = nodes[0].coordinate
    const zoom = clamp(DEFAULT_STOP_ZOOM - 1.0, zMin, zMax)
    return {
      center: [normalizeLongitude(only.lng), only.lat],
      zoom,
      pitch: computeCameraPitch(zoom),
      focusedNodeIndices: [0],
      focusedNodeCount: 1,
      totalNodeCount: 1,
      usedDenseFocus: false
    }
  }

  const W = Math.max(64, viewport.width)
  const H = Math.max(64, viewport.height)
  const aspect = W / H
  const isPortrait = H > W
  const refW = Math.sqrt(OVERVIEW_REF_AREA * aspect)
  const refH = Math.sqrt(OVERVIEW_REF_AREA / aspect)

  const vectors = nodes.map((n) => toUnitVector(n.coordinate))
  const fullCap = computeEnclosingCapRadiusDeg(vectors)
  const allIndices = nodes.map((_, idx) => idx)
  const fullBounds = computeBoundsForIndices(nodes, allIndices)
  const fullRefZoom = computeRawOverviewZoom(fullBounds, fullCap.radiusDeg, refW, refH, projection)

  const needsDenseFocus =
    (projection === 'globe' &&
      (fullCap.radiusDeg > GLOBE_OVERVIEW_MAX_CAP_DEG || fullRefZoom < GLOBE_MIN_ZOOM)) ||
    (isPortrait && projection === 'mercator' && fullRefZoom < PORTRAIT_MERCATOR_MIN_REF_ZOOM)

  let focusIndices: number[] = allIndices
  let usedDenseFocus = false

  if (needsDenseFocus) {
    const focusCapRadiusDeg =
      projection === 'globe'
        ? isPortrait
          ? clamp(GLOBE_FOCUS_CAP_RADIUS_DEG * Math.pow(aspect, 0.5), 26, GLOBE_FOCUS_CAP_RADIUS_DEG)
          : GLOBE_FOCUS_CAP_RADIUS_DEG
        : clamp(48 * Math.pow(aspect, 0.5), 30, 48)

    const candidates: [number, number, number][] = [...vectors]

    if (nodes.length <= 80) {
      const maxPairDeg = focusCapRadiusDeg * 2
      for (let i = 0; i < vectors.length; i++) {
        for (let j = i + 1; j < vectors.length; j++) {
          if (angularDistDeg(vectors[i], vectors[j]) <= maxPairDeg) {
            const mid = normalizeVec3([
              vectors[i][0] + vectors[j][0],
              vectors[i][1] + vectors[j][1],
              vectors[i][2] + vectors[j][2]
            ])
            if (mid) candidates.push(mid)
          }
        }
      }
    } else {
      // Deterministic local neighborhood centroids for large node counts
      for (let i = 0; i < vectors.length; i++) {
        let sx = 0
        let sy = 0
        let sz = 0
        for (let j = 0; j < vectors.length; j++) {
          if (angularDistDeg(vectors[i], vectors[j]) <= focusCapRadiusDeg) {
            sx += vectors[j][0]
            sy += vectors[j][1]
            sz += vectors[j][2]
          }
        }
        const centroid = normalizeVec3([sx, sy, sz])
        if (centroid) candidates.push(centroid)
      }
    }

    const lastIdx = nodes.length - 1
    let bestIndices: number[] = [lastIdx]
    let bestPhotos = -1
    let bestMeanDist = Infinity
    let bestHasLast = false

    for (const cand of candidates) {
      const covered: number[] = []
      let sumDist = 0
      let totalPhotos = 0
      let hasLast = false

      for (let i = 0; i < vectors.length; i++) {
        const d = angularDistDeg(cand, vectors[i])
        if (d <= focusCapRadiusDeg) {
          covered.push(i)
          sumDist += d
          totalPhotos += countVisiblePhotosInNode(nodes[i], photos)
          if (i === lastIdx) hasLast = true
        }
      }

      if (covered.length === 0) continue
      const meanDist = sumDist / covered.length

      const isBetter =
        covered.length > bestIndices.length ||
        (covered.length === bestIndices.length && totalPhotos > bestPhotos) ||
        (covered.length === bestIndices.length &&
          totalPhotos === bestPhotos &&
          meanDist < bestMeanDist - 1e-6) ||
        (covered.length === bestIndices.length &&
          totalPhotos === bestPhotos &&
          Math.abs(meanDist - bestMeanDist) <= 1e-6 &&
          hasLast &&
          !bestHasLast)

      if (isBetter) {
        bestIndices = covered
        bestPhotos = totalPhotos
        bestMeanDist = meanDist
        bestHasLast = hasLast
      }
    }

    const acceptSubset =
      projection === 'globe'
        ? bestIndices.length < nodes.length
        : bestIndices.length >= 2 && bestIndices.length < nodes.length

    if (acceptSubset) {
      focusIndices = bestIndices
      usedDenseFocus = true
    }
  }

  const focusVectors = focusIndices.map((idx) => vectors[idx])
  const focusCap = usedDenseFocus ? computeEnclosingCapRadiusDeg(focusVectors) : fullCap
  const finalBounds = usedDenseFocus ? computeBoundsForIndices(nodes, focusIndices) : fullBounds
  const rawZoom = computeRawOverviewZoom(finalBounds, focusCap.radiusDeg, W, H, projection)

  const zoom = clamp(rawZoom, zMin, zMax)
  return {
    center: [finalBounds.centerLng, finalBounds.centerLat],
    zoom,
    pitch: computeCameraPitch(zoom),
    focusedNodeIndices: focusIndices,
    focusedNodeCount: focusIndices.length,
    totalNodeCount: nodes.length,
    usedDenseFocus
  }
}
