import type { GeoPoint } from '../types/project'
import { normalizeLongitude } from '../utils/geo'

export const EARTH_RADIUS_KM = 6371
const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI
const MAX_MERCATOR_LAT = 85.05112878

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function easeInOutCubic(u: number): number {
  const t = clamp(u, 0, 1)
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

export function easeOutCubic(u: number): number {
  const t = clamp(u, 0, 1)
  return 1 - Math.pow(1 - t, 3)
}

export function toUnitVector(point: GeoPoint): [number, number, number] {
  const lat = point.lat * DEG_TO_RAD
  const lng = point.lng * DEG_TO_RAD
  const cosLat = Math.cos(lat)
  return [cosLat * Math.cos(lng), cosLat * Math.sin(lng), Math.sin(lat)]
}

export function vectorToGeoPoint(v: [number, number, number]): GeoPoint {
  const [x, y, z] = v
  const hyp = Math.sqrt(x * x + y * y)
  const lat = Math.atan2(z, hyp) * RAD_TO_DEG
  const lng = normalizeLongitude(Math.atan2(y, x) * RAD_TO_DEG)
  return { lat, lng }
}

export function computeSphericalAngleRad(from: GeoPoint, to: GeoPoint): number {
  const v1 = toUnitVector(from)
  const v2 = toUnitVector(to)
  const dot = clamp(v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2], -1, 1)
  return Math.acos(dot)
}

export function computeGreatCircleDistanceKm(from: GeoPoint, to: GeoPoint): number {
  return EARTH_RADIUS_KM * computeSphericalAngleRad(from, to)
}

function buildOrthogonalUnitVector(v: [number, number, number]): [number, number, number] {
  const ref: [number, number, number] = Math.abs(v[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]
  const cx = v[1] * ref[2] - v[2] * ref[1]
  const cy = v[2] * ref[0] - v[0] * ref[2]
  const cz = v[0] * ref[1] - v[1] * ref[0]
  const len = Math.hypot(cx, cy, cz) || 1
  return [cx / len, cy / len, cz / len]
}

/**
 * Evaluates a point along the great-circle Slerp arc at normalized progress s in [0, 1].
 * Naturally avoids wrapping across the 180° antimeridian.
 */
export function slerpPoint(from: GeoPoint, to: GeoPoint, s: number): GeoPoint {
  const t = clamp(s, 0, 1)
  if (t <= 0) {
    return { lat: from.lat, lng: normalizeLongitude(from.lng) }
  }
  if (t >= 1) {
    return { lat: to.lat, lng: normalizeLongitude(to.lng) }
  }

  const v1 = toUnitVector(from)
  const v2 = toUnitVector(to)
  const dot = clamp(v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2], -1, 1)
  const omega = Math.acos(dot)

  if (omega < 1e-6) {
    return { lat: from.lat, lng: normalizeLongitude(from.lng) }
  }

  const sinOmega = Math.sin(omega)
  if (sinOmega < 1e-6) {
    // Near-antipodal fallback: rotate smoothly along a deterministic orthogonal great circle
    const ortho = buildOrthogonalUnitVector(v1)
    const angle = t * Math.PI
    const cosA = Math.cos(angle)
    const sinA = Math.sin(angle)
    return vectorToGeoPoint([
      v1[0] * cosA + ortho[0] * sinA,
      v1[1] * cosA + ortho[1] * sinA,
      v1[2] * cosA + ortho[2] * sinA
    ])
  }

  const w1 = Math.sin((1 - t) * omega) / sinOmega
  const w2 = Math.sin(t * omega) / sinOmega
  return vectorToGeoPoint([
    w1 * v1[0] + w2 * v2[0],
    w1 * v1[1] + w2 * v2[1],
    w1 * v1[2] + w2 * v2[2]
  ])
}

/**
 * Samples the great-circle path from `from` up to normalized progress `s` in [0, 1].
 */
export function slerpPathToProgress(
  from: GeoPoint,
  to: GeoPoint,
  s: number,
  maxSteps: number = 96
): [number, number][] {
  const sClamped = clamp(s, 0, 1)
  if (sClamped <= 0) return []

  const omega = computeSphericalAngleRad(from, to)
  if (omega < 1e-6) {
    const startLng = normalizeLongitude(from.lng)
    return [
      [startLng, from.lat],
      [startLng, from.lat]
    ]
  }

  const arcDeg = omega * sClamped * RAD_TO_DEG
  const steps = Math.max(2, Math.min(maxSteps, Math.ceil(arcDeg * 1.5)))
  const coords: [number, number][] = []

  for (let i = 0; i <= steps; i++) {
    const pt = slerpPoint(from, to, (i / steps) * sClamped)
    coords.push([pt.lng, pt.lat])
  }

  return coords
}

function bearingBetween(a: GeoPoint, b: GeoPoint): number {
  const lat1 = a.lat * DEG_TO_RAD
  const lat2 = b.lat * DEG_TO_RAD
  const dLng = (b.lng - a.lng) * DEG_TO_RAD
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  const deg = Math.atan2(y, x) * RAD_TO_DEG
  return ((deg % 360) + 360) % 360
}

/**
 * Computes clockwise-from-North forward bearing in [0, 360) at progress `s`.
 */
export function computeForwardBearing(
  from: GeoPoint,
  to: GeoPoint,
  s: number,
  epsilon: number = 0.002
): number {
  const omega = computeSphericalAngleRad(from, to)
  if (omega < 1e-6) return 0

  const sClamped = clamp(s, 0, 1)
  if (sClamped + epsilon <= 1) {
    const p1 = slerpPoint(from, to, sClamped)
    const p2 = slerpPoint(from, to, sClamped + epsilon)
    return bearingBetween(p1, p2)
  }

  const p1 = slerpPoint(from, to, Math.max(0, 1 - epsilon))
  return bearingBetween(p1, { lat: to.lat, lng: normalizeLongitude(to.lng) })
}

/**
 * Shortest angular longitude span in [0, 180] degrees (handles antimeridian wrapping).
 */
export function shortestDeltaLngDeg(lng1: number, lng2: number): number {
  const diff = Math.abs(normalizeLongitude(lng2) - normalizeLongitude(lng1))
  return diff > 180 ? 360 - diff : diff
}

/**
 * Normalized Web Mercator Y coordinate in [0, 1] for latitude in degrees.
 */
export function mercatorY(latDeg: number): number {
  const clampedLat = clamp(latDeg, -MAX_MERCATOR_LAT, MAX_MERCATOR_LAT)
  const rad = clampedLat * DEG_TO_RAD
  return 0.5 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / (2 * Math.PI)
}

/**
 * Deterministic 32-bit FNV-1a hash normalized to [0, 1).
 */
export function deterministicHash01(seed: string): number {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) / 4294967296
}
