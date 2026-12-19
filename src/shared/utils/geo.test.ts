import { describe, expect, it } from 'vitest'
import {
  computeCentroid,
  formatCoordinate,
  haversineMeters,
  slerpGreatCircle,
  splitAntimeridianSegments
} from './geo'

describe('geo utilities', () => {
  it('computes haversine distance accurately for short and long routes', () => {
    const asakusa = { lat: 35.7148, lng: 139.7967 }
    const skytree = { lat: 35.7101, lng: 139.8107 }
    const shortDist = haversineMeters(asakusa, skytree)
    expect(shortDist).toBeGreaterThan(1200)
    expect(shortDist).toBeLessThan(1600)

    const taipei = { lat: 25.033, lng: 121.5654 }
    const tokyo = { lat: 35.6812, lng: 139.7671 }
    const longDistKm = haversineMeters(taipei, tokyo) / 1000
    expect(longDistKm).toBeGreaterThan(2050)
    expect(longDistKm).toBeLessThan(2160)
  })

  it('computes circular longitude centroid safely across antimeridian', () => {
    const center = computeCentroid([
      { lat: 10, lng: 179 },
      { lat: 12, lng: -179 }
    ])
    expect(center.lat).toBeCloseTo(11, 5)
    expect(Math.abs(center.lng)).toBeCloseTo(180, 4)
  })

  it('interpolates Slerp great circle across antimeridian without wrapping through 0°', () => {
    const tokyo = { lat: 35.6812, lng: 139.7671 }
    const vancouver = { lat: 49.2827, lng: -123.1207 }
    const points = slerpGreatCircle(tokyo, vancouver, 24)

    expect(points.length).toBe(25)
    for (const [lng, lat] of points) {
      expect(lat).toBeGreaterThan(30)
      expect(lat).toBeLessThan(65)
      // Route stays in the Pacific hemisphere (never crosses 0° Prime Meridian)
      expect(Math.abs(lng)).toBeGreaterThan(110)
    }

    const split = splitAntimeridianSegments(points)
    expect(split.length).toBe(2)
    expect(split[0][split[0].length - 1][0]).toBeCloseTo(180, 4)
    expect(split[1][0][0]).toBeCloseTo(-180, 4)
  })

  it('formats coordinates with hemisphere suffixes', () => {
    expect(formatCoordinate({ lat: 25.033, lng: 121.5654 })).toBe('25.0330°N, 121.5654°E')
    expect(formatCoordinate({ lat: -33.8688, lng: -151.2093 })).toBe('33.8688°S, 151.2093°W')
  })
})
