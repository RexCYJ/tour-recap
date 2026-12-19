import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatNominatimPlace, NominatimService } from './nominatimService'

describe('NominatimService', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (dir) {
        await rm(dir, { recursive: true, force: true })
      }
    }
  })

  it('formats Traditional Chinese / structured Nominatim payloads cleanly', () => {
    const formatted = formatNominatimPlace({
      name: '淺草寺',
      display_name: '淺草寺, 台東區, 東京都, 日本',
      address: {
        tourism: '淺草寺',
        city_district: '台東區',
        city: '東京都',
        country: '日本'
      }
    })

    expect(formatted.placeName).toBe('東京都 · 淺草寺')
    expect(formatted.city).toBe('東京都')
    expect(formatted.country).toBe('日本')
  })

  it('persists reverse geocode results and reuses cache for nearby coordinates', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tour-recap-nominatim-'))
    tempDirs.push(dir)
    const cacheFilePath = join(dir, 'nominatim-cache.json')

    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          name: '台北101',
          display_name: '台北101, 信義區, 台北市, 台灣',
          address: {
            tourism: '台北101',
            city: '台北市',
            country: '台灣'
          }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    })

    const service1 = new NominatimService({
      cacheFilePath,
      minIntervalMs: 1100,
      nearbyRadiusMeters: 150,
      fetcher: mockFetch as unknown as typeof fetch,
      sleep: async () => undefined
    })

    const first = await service1.reverseGeocode(25.03396, 121.56447)
    expect(first?.placeName).toBe('台北市 · 台北101')
    expect(mockFetch).toHaveBeenCalledTimes(1)

    // Within ~40m -> should hit in-memory nearby cache without calling fetch
    const nearby = await service1.reverseGeocode(25.03415, 121.56465)
    expect(nearby?.placeName).toBe('台北市 · 台北101')
    expect(mockFetch).toHaveBeenCalledTimes(1)

    // New service instance reading from persisted JSON file -> still hits cache
    const service2 = new NominatimService({
      cacheFilePath,
      minIntervalMs: 1100,
      nearbyRadiusMeters: 150,
      fetcher: mockFetch as unknown as typeof fetch,
      sleep: async () => undefined
    })
    const persisted = await service2.reverseGeocode(25.034, 121.5645)
    expect(persisted?.placeName).toBe('台北市 · 台北101')
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('enforces >= minIntervalMs between consecutive upstream requests and skips caching errors', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tour-recap-rate-'))
    tempDirs.push(dir)
    const cacheFilePath = join(dir, 'nominatim-cache.json')

    let fakeClock = 10_000
    const sleeps: number[] = []
    const callTimestamps: number[] = []

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      callTimestamps.push(fakeClock)
      const urlStr = String(input)
      if (urlStr.includes('lat=10.000000')) {
        return new Response('Server error', { status: 500 })
      }
      return new Response(
        JSON.stringify({
          name: 'Place',
          display_name: 'Place, Country',
          address: { country: 'Country' }
        }),
        { status: 200 }
      )
    })

    const service = new NominatimService({
      cacheFilePath,
      minIntervalMs: 1100,
      fetcher: mockFetch as unknown as typeof fetch,
      now: () => fakeClock,
      sleep: async (ms) => {
        sleeps.push(ms)
        fakeClock += ms
      }
    })

    const [r1, r2, r3] = await Promise.all([
      service.reverseGeocode(10, 10),
      service.reverseGeocode(20, 20),
      service.searchPlaces('Tokyo')
    ])

    expect(r1).toBeNull()
    expect(r2?.placeName).toBe('Place')
    expect(r3).toEqual([])
    expect(callTimestamps).toEqual([10_000, 11_100, 12_200])
    expect(sleeps).toEqual([1100, 1100])

    // Failed r1 (500) must not be cached, so retrying triggers another fetch
    await service.reverseGeocode(10, 10)
    expect(mockFetch).toHaveBeenCalledTimes(4)
  })
})
