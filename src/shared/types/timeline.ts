import type { FeatureCollection } from 'geojson'
import type { GeoPoint, TransportMode } from './project'

export interface ViewportSize {
  width: number
  height: number
}

export interface CameraPadding {
  top: number
  right: number
  bottom: number
  left: number
}

export type HudCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface CameraState {
  center: [number, number]
  zoom: number
  pitch: number
  bearing: number
  padding: CameraPadding
}

export interface ActivePhotoState {
  photoId: string
  nodeId: string
  orderIndex: number
  totalInNode: number
  opacity: number
  scale: number
  offsetY: number
  rotationDeg: number
}

export interface VehicleMarkerState {
  lng: number
  lat: number
  bearing: number
  mode: Exclude<TransportMode, 'none'>
  arcAltitudeRatio?: number
}

export interface FrameState {
  timeSec: number
  totalDurationSec: number
  phase: 'EMPTY' | 'DWELL' | 'TRAVEL' | 'OVERVIEW'
  activeNodeId: string | null
  activeSegmentId: string | null
  segmentProgress: number
  camera: CameraState
  completedRouteGeoJson: FeatureCollection
  activeRouteGeoJson: FeatureCollection
  nodesGeoJson: FeatureCollection
  vehicle: VehicleMarkerState | null
  activePhotos: ActivePhotoState[]
  hud: {
    timestamp: string
    placeName: string
    subtitle?: string
    country?: string
    coordinate: GeoPoint | null
    corner: HudCorner
    visible: boolean
    opacity: number
  }
}
