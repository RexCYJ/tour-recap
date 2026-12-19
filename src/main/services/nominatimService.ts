import { mkdir, readFile, rename, writeFile } from 'fs/promises'
import { dirname } from 'path'
import type { GeocodeSearchItem, ReverseGeocodeResult } from '@shared/types/ipc'
import { haversineMeters } from '@shared/utils/geo'

interface NominatimAddress {
  tourism?: string
  historic?: string
  amenity?: string
  leisure?: string
  attraction?: string
  building?: string
  neighbourhood?: string
  suburb?: string
  city_district?: string
  district?: string
  town?: string
  village?: string
  city?: string
  municipality?: string
  county?: string
  state?: string
  country?: string
}

interface NominatimReversePayload {
  name?: string
  display_name?: string
  address?: NominatimAddress
}

interface NominatimSearchPayloadItem {
  name?: string
  display_name?: string
  lat: string
  lon: string
  address?: NominatimAddress
}

interface CachedReverseEntry {
  lat: number
  lng: number
  result: ReverseGeocodeResult
  updatedAt: string
}

interface CachedSearchEntry {
  results: GeocodeSearchItem[]
  updatedAt: string
}

interface NominatimCacheStore {
  version: 1
  reverse: Record<string, CachedReverseEntry[]>
  search: Record<string, CachedSearchEntry>
}

export interface NominatimServiceOptions {
  cacheFilePath: string
  minIntervalMs?: number
  nearbyRadiusMeters?: number
  fetcher?: typeof fetch
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

const DEFAULT_HEADERS = {
  'User-Agent': 'TourRecap/0.1.0 (Desktop Travel Route App; OpenStreetMap Nominatim Client)',
  'Accept-Language': 'zh-TW,zh-Hant,zh,en'
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function gridCoords(lat: number, lng: number): [number, number] {
  return [Math.round(lat * 1000), Math.round(lng * 1000)]
}

function gridKey(latCell: number, lngCell: number): string {
  return `${latCell},${lngCell}`
}

export function formatNominatimPlace(payload: {
  name?: string
  display_name?: string
  address?: NominatimAddress
}): ReverseGeocodeResult {
  const addr = payload.address ?? {}
  const country = addr.country?.trim() || undefined
  const city =
    (addr.city ?? addr.town ?? addr.municipality ?? addr.county ?? addr.state)?.trim() || undefined

  const specific =
    payload.name?.trim() ||
    addr.tourism?.trim() ||
    addr.attraction?.trim() ||
    addr.historic?.trim() ||
    addr.leisure?.trim() ||
    addr.amenity?.trim() ||
    addr.suburb?.trim() ||
    addr.city_district?.trim() ||
    addr.district?.trim() ||
    addr.neighbourhood?.trim() ||
    addr.village?.trim()

  let placeName = ''
  if (specific && city && specific !== city) {
    placeName = `${city} · ${specific}`
  } else if (specific) {
    placeName = specific
  } else if (city && country) {
    placeName = `${country} · ${city}`
  } else if (city) {
    placeName = city
  } else if (country) {
    placeName = country
  } else if (payload.display_name) {
    placeName = payload.display_name.split(',')[0].trim()
  } else {
    placeName = '未知地點'
  }

  return {
    placeName,
    country,
    city,
    displayName: payload.display_name?.trim() || placeName
  }
}

export class NominatimService {
  private readonly cacheFilePath: string
  private readonly minIntervalMs: number
  private readonly nearbyRadiusMeters: number
  private readonly fetcher: typeof fetch
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>

  private cache: NominatimCacheStore | null = null
  private loadPromise: Promise<NominatimCacheStore> | null = null
  private writeChain: Promise<void> = Promise.resolve()
  private requestQueueTail: Promise<void> = Promise.resolve()
  private lastRequestStartMs = -Infinity
  private inFlightReverse = new Map<string, Promise<ReverseGeocodeResult | null>>()

  constructor(options: NominatimServiceOptions) {
    this.cacheFilePath = options.cacheFilePath
    this.minIntervalMs = options.minIntervalMs ?? 1100
    this.nearbyRadiusMeters = options.nearbyRadiusMeters ?? 150
    this.fetcher = options.fetcher ?? fetch
    this.now = options.now ?? Date.now
    this.sleep = options.sleep ?? defaultSleep
  }

  private async loadCache(): Promise<NominatimCacheStore> {
    if (this.cache) return this.cache
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        try {
          const raw = await readFile(this.cacheFilePath, 'utf-8')
          const parsed = JSON.parse(raw) as Partial<NominatimCacheStore>
          this.cache = {
            version: 1,
            reverse: parsed.reverse && typeof parsed.reverse === 'object' ? parsed.reverse : {},
            search: parsed.search && typeof parsed.search === 'object' ? parsed.search : {}
          }
        } catch {
          this.cache = {
            version: 1,
            reverse: {},
            search: {}
          }
        }
        return this.cache
      })()
    }
    return this.loadPromise
  }

  private saveCache(): Promise<void> {
    this.writeChain = this.writeChain.then(async () => {
      if (!this.cache) return
      await mkdir(dirname(this.cacheFilePath), { recursive: true })
      const tempPath = `${this.cacheFilePath}.${Date.now()}.tmp`
      await writeFile(tempPath, JSON.stringify(this.cache, null, 2), 'utf-8')
      await rename(tempPath, this.cacheFilePath)
    })
    return this.writeChain
  }

  private findNearbyCachedReverse(
    store: NominatimCacheStore,
    lat: number,
    lng: number
  ): ReverseGeocodeResult | null {
    const [baseLat, baseLng] = gridCoords(lat, lng)
    let bestEntry: CachedReverseEntry | null = null
    let bestDist = Infinity

    for (let dLat = -1; dLat <= 1; dLat++) {
      for (let dLng = -1; dLng <= 1; dLng++) {
        const key = gridKey(baseLat + dLat, baseLng + dLng)
        const bucket = store.reverse[key]
        if (!bucket) continue

        for (const entry of bucket) {
          const dist = haversineMeters({ lat, lng }, { lat: entry.lat, lng: entry.lng })
          if (dist <= this.nearbyRadiusMeters && dist < bestDist) {
            bestDist = dist
            bestEntry = entry
          }
        }
      }
    }

    return bestEntry ? bestEntry.result : null
  }

  private enqueueRateLimited<T>(fn: () => Promise<T>): Promise<T> {
    const task = this.requestQueueTail.then(async () => {
      const elapsed = this.now() - this.lastRequestStartMs
      const waitMs = this.minIntervalMs - elapsed
      if (waitMs > 0) {
        await this.sleep(waitMs)
      }
      this.lastRequestStartMs = this.now()
      return fn()
    })

    this.requestQueueTail = task.then(
      () => undefined,
      () => undefined
    )

    return task
  }

  async reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult | null> {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

    const store = await this.loadCache()
    const cached = this.findNearbyCachedReverse(store, lat, lng)
    if (cached) {
      return cached
    }

    const [latCell, lngCell] = gridCoords(lat, lng)
    const cellKey = gridKey(latCell, lngCell)
    const existingInFlight = this.inFlightReverse.get(cellKey)
    if (existingInFlight) {
      return existingInFlight
    }

    const pending = (async (): Promise<ReverseGeocodeResult | null> => {
      try {
        const result = await this.enqueueRateLimited(async () => {
          const recheck = this.findNearbyCachedReverse(store, lat, lng)
          if (recheck) return recheck

          const url = new URL('https://nominatim.openstreetmap.org/reverse')
          url.searchParams.set('format', 'jsonv2')
          url.searchParams.set('lat', lat.toFixed(6))
          url.searchParams.set('lon', lng.toFixed(6))
          url.searchParams.set('zoom', '16')
          url.searchParams.set('addressdetails', '1')

          const response = await this.fetcher(url.toString(), {
            headers: DEFAULT_HEADERS,
            signal: AbortSignal.timeout(10000)
          })
          if (!response.ok) {
            return null
          }

          const payload = (await response.json()) as NominatimReversePayload
          const formatted = formatNominatimPlace(payload)

          const bucket = store.reverse[cellKey] ?? []
          bucket.push({
            lat,
            lng,
            result: formatted,
            updatedAt: new Date().toISOString()
          })
          store.reverse[cellKey] = bucket
          await this.saveCache()
          return formatted
        })
        return result
      } catch {
        return null
      } finally {
        this.inFlightReverse.delete(cellKey)
      }
    })()

    this.inFlightReverse.set(cellKey, pending)
    return pending
  }

  async searchPlaces(query: string): Promise<GeocodeSearchItem[]> {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return []

    const store = await this.loadCache()
    const cached = store.search[normalized]
    if (cached) {
      return cached.results
    }

    try {
      return await this.enqueueRateLimited(async () => {
        const recheck = store.search[normalized]
        if (recheck) return recheck.results

        const url = new URL('https://nominatim.openstreetmap.org/search')
        url.searchParams.set('format', 'jsonv2')
        url.searchParams.set('q', query.trim())
        url.searchParams.set('addressdetails', '1')
        url.searchParams.set('limit', '6')

        const response = await this.fetcher(url.toString(), {
          headers: DEFAULT_HEADERS,
          signal: AbortSignal.timeout(10000)
        })
        if (!response.ok) {
          return []
        }

        const payload = (await response.json()) as NominatimSearchPayloadItem[]
        if (!Array.isArray(payload)) {
          return []
        }

        const results: GeocodeSearchItem[] = payload
          .map((item): GeocodeSearchItem | null => {
            const lat = Number(item.lat)
            const lng = Number(item.lon)
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
            const formatted = formatNominatimPlace(item)
            return {
              placeName: formatted.placeName,
              displayName: formatted.displayName,
              lat,
              lng,
              country: formatted.country,
              city: formatted.city
            }
          })
          .filter((item): item is GeocodeSearchItem => item !== null)

        store.search[normalized] = {
          results,
          updatedAt: new Date().toISOString()
        }
        await this.saveCache()
        return results
      })
    } catch {
      return []
    }
  }
}
