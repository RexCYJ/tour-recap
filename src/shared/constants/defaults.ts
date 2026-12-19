import type { AppSettings, CanvasSettings, MapSettings, TourProject } from '../types/project'

export const OPENFREEMAP_STYLES = {
  positron: 'https://tiles.openfreemap.org/styles/positron',
  liberty: 'https://tiles.openfreemap.org/styles/liberty'
} as const

export const DEFAULT_CLUSTERING_RADIUS_METERS = 200
export const DEFAULT_CLUSTERING_MAX_GAP_MINUTES = 60
export const DEFAULT_BASE_DWELL_SEC = 2.0
export const DEFAULT_EXTRA_PHOTO_DWELL_SEC = 1.2

export const DEFAULT_CANVAS_SETTINGS: CanvasSettings = {
  aspectRatio: '16:9',
  orientation: 'landscape',
  projection: 'globe',
  theme: 'tech',
  globalSpeedMultiplier: 1.0,
  showHud: true,
  showAttribution: true,
  photoCardSize: 'S',
  photoCardPosition: 'quarter-3',
  fontSize: 'M'
}

export const DEFAULT_MAP_SETTINGS: MapSettings = {
  styleUrl: OPENFREEMAP_STYLES.positron,
  clusteringRadiusMeters: DEFAULT_CLUSTERING_RADIUS_METERS,
  clusteringMaxGapMinutes: DEFAULT_CLUSTERING_MAX_GAP_MINUTES
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  defaultMapStyleUrl: OPENFREEMAP_STYLES.positron,
  defaultClusteringRadiusMeters: DEFAULT_CLUSTERING_RADIUS_METERS,
  defaultClusteringMaxGapMinutes: DEFAULT_CLUSTERING_MAX_GAP_MINUTES
}

export function createEmptyProject(styleUrl: string = OPENFREEMAP_STYLES.positron): TourProject {
  const now = new Date().toISOString()
  return {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    name: '未命名旅遊專案',
    createdAt: now,
    updatedAt: now,
    photos: {},
    nodes: [],
    segments: [],
    canvas: { ...DEFAULT_CANVAS_SETTINGS },
    map: {
      ...DEFAULT_MAP_SETTINGS,
      styleUrl
    }
  }
}
