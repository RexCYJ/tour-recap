import type { GeoPoint } from '../types/project'

const EARTH_RADIUS_METERS = 6371000
const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function normalizeLongitude(lng: number): number {
  let normalized = ((lng + 180) % 360 + 360) % 360 - 180
  if (normalized === -180 && lng > 0) {
    normalized = 180
  }
  return normalized
}

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const lat1 = a.lat * DEG_TO_RAD
  const lat2 = b.lat * DEG_TO_RAD
  const dLat = (b.lat - a.lat) * DEG_TO_RAD
  const dLng = (b.lng - a.lng) * DEG_TO_RAD

  const sinHalfLat = Math.sin(dLat / 2)
  const sinHalfLng = Math.sin(dLng / 2)
  const h =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1) * Math.cos(lat2) * sinHalfLng * sinHalfLng

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function computeCentroid(points: GeoPoint[]): GeoPoint {
  if (points.length === 0) {
    return { lat: 0, lng: 0 }
  }
  if (points.length === 1) {
    return { lat: points[0].lat, lng: normalizeLongitude(points[0].lng) }
  }

  let latSum = 0
  let sinLngSum = 0
  let cosLngSum = 0

  for (const p of points) {
    latSum += p.lat
    const lngRad = p.lng * DEG_TO_RAD
    sinLngSum += Math.sin(lngRad)
    cosLngSum += Math.cos(lngRad)
  }

  const lat = latSum / points.length
  const lng =
    Math.abs(sinLngSum) < 1e-12 && Math.abs(cosLngSum) < 1e-12
      ? normalizeLongitude(points[0].lng)
      : Math.atan2(sinLngSum, cosLngSum) * RAD_TO_DEG

  return { lat, lng: normalizeLongitude(lng) }
}

export function computeClusterRadiusMeters(center: GeoPoint, points: GeoPoint[]): number {
  if (points.length === 0) return 0
  let maxDist = 0
  for (const p of points) {
    const dist = haversineMeters(center, p)
    if (dist > maxDist) {
      maxDist = dist
    }
  }
  return Math.round(maxDist)
}

export function formatCoordinate(point: GeoPoint): string {
  const latHem = point.lat >= 0 ? 'N' : 'S'
  const lngNorm = normalizeLongitude(point.lng)
  const lngHem = lngNorm >= 0 ? 'E' : 'W'
  return `${Math.abs(point.lat).toFixed(4)}°${latHem}, ${Math.abs(lngNorm).toFixed(4)}°${lngHem}`
}

function toUnitVector(point: GeoPoint): [number, number, number] {
  const lat = point.lat * DEG_TO_RAD
  const lng = point.lng * DEG_TO_RAD
  const cosLat = Math.cos(lat)
  return [cosLat * Math.cos(lng), cosLat * Math.sin(lng), Math.sin(lat)]
}

function vectorToLngLat(v: [number, number, number]): [number, number] {
  const [x, y, z] = v
  const hyp = Math.sqrt(x * x + y * y)
  const lat = Math.atan2(z, hyp) * RAD_TO_DEG
  const lng = normalizeLongitude(Math.atan2(y, x) * RAD_TO_DEG)
  return [lng, lat]
}

export function slerpGreatCircle(
  from: GeoPoint,
  to: GeoPoint,
  steps: number = 40
): [number, number][] {
  const count = Math.max(2, Math.floor(steps))
  const v1 = toUnitVector(from)
  const v2 = toUnitVector(to)
  const dot = clamp(v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2], -1, 1)
  const omega = Math.acos(dot)

  if (omega < 1e-6) {
    return [
      [normalizeLongitude(from.lng), from.lat],
      [normalizeLongitude(to.lng), to.lat]
    ]
  }

  const sinOmega = Math.sin(omega)
  const result: [number, number][] = []

  for (let i = 0; i <= count; i++) {
    const t = i / count
    const w1 = Math.sin((1 - t) * omega) / sinOmega
    const w2 = Math.sin(t * omega) / sinOmega
    const vx = w1 * v1[0] + w2 * v2[0]
    const vy = w1 * v1[1] + w2 * v2[1]
    const vz = w1 * v1[2] + w2 * v2[2]
    result.push(vectorToLngLat([vx, vy, vz]))
  }

  return result
}

/**
 * Splits a coordinate sequence whenever consecutive longitudes cross the antimeridian
 * so 2D Mercator renderers do not draw horizontal wrap-around lines across the map.
 */
export function splitAntimeridianSegments(coords: [number, number][]): [number, number][][] {
  if (coords.length < 2) return coords.length === 0 ? [] : [coords]

  const lines: [number, number][][] = []
  let current: [number, number][] = [coords[0]]

  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1]
    const curr = coords[i]
    const dLng = curr[0] - prev[0]

    if (Math.abs(dLng) > 180) {
      const adjustedCurrLng = dLng > 0 ? curr[0] - 360 : curr[0] + 360
      const edgeLng = dLng > 0 ? -180 : 180
      const denom = adjustedCurrLng - prev[0]
      const frac = Math.abs(denom) > 1e-9 ? clamp((edgeLng - prev[0]) / denom, 0, 1) : 0.5
      const edgeLat = prev[1] + (curr[1] - prev[1]) * frac
      const oppositeEdgeLng = -edgeLng

      current.push([edgeLng, edgeLat])
      lines.push(current)
      current = [
        [oppositeEdgeLng, edgeLat],
        curr
      ]
    } else {
      current.push(curr)
    }
  }

  if (current.length > 0) {
    lines.push(current)
  }

  return lines
}
