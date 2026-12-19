export type ThemeId = 'original' | 'tech' | 'diary' | 'retro' | 'rococo'

export type ProjectionMode = 'globe' | 'mercator'

export type AspectRatio = '16:9' | '4:3' | '1:1'

export type Orientation = 'landscape' | 'portrait'

export type TransportMode = 'plane' | 'train' | 'car' | 'bus' | 'walk' | 'boat' | 'none'

export type PhotoCardSize = 'S' | 'M' | 'L'

export type OverlayFontSize = 'S' | 'M' | 'L'

export type PhotoCardPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'quarter-1'
  | 'quarter-2'
  | 'quarter-3'

export interface GeoPoint {
  lat: number
  lng: number
}

export interface PhotoItem {
  id: string
  sourcePath: string
  fileName: string
  capturedAt: string
  timeSource: 'exif' | 'mtime' | 'manual'
  gps: GeoPoint | null
  gpsSource: 'exif' | 'manual' | 'none'
  width: number
  height: number
  thumbKey: string
  previewKey: string
  hidden: boolean
  missing?: boolean
}

export interface TimelineNode {
  id: string
  type: 'photo-cluster' | 'waypoint'
  timestamp: string
  coordinate: GeoPoint
  placeName: string
  country?: string
  city?: string
  isCustomPlaceName: boolean
  photoIds: string[]
  dwellDurationSec: number
  clusterRadiusMeters: number
}

export interface RouteSegment {
  id: string
  fromNodeId: string
  toNodeId: string
  transportMode: TransportMode
  durationSec: number
  speedMultiplier: number
}

export interface CanvasSettings {
  aspectRatio: AspectRatio
  orientation: Orientation
  projection: ProjectionMode
  theme: ThemeId
  globalSpeedMultiplier: number
  showHud: boolean
  showAttribution: boolean
  photoCardSize: PhotoCardSize
  photoCardPosition: PhotoCardPosition
  fontSize: OverlayFontSize
}

export interface MapSettings {
  styleUrl: string
  clusteringRadiusMeters: number
  clusteringMaxGapMinutes: number
}

export interface TourProject {
  schemaVersion: 1
  id: string
  name: string
  createdAt: string
  updatedAt: string
  photos: Record<string, PhotoItem>
  nodes: TimelineNode[]
  segments: RouteSegment[]
  canvas: CanvasSettings
  map: MapSettings
}

export interface AppSettings {
  defaultMapStyleUrl: string
  defaultClusteringRadiusMeters: number
  defaultClusteringMaxGapMinutes: number
}
