import type {
  ExportConfig,
  ExportEncoderOption,
  ExportInitPayload,
  ExportProgress,
  ExportResult,
  ExportSeekAckPayload,
  ExportSeekFramePayload
} from './export'
import type { AppSettings, PhotoItem, TourProject } from './project'

export interface PhotoImportProgress {
  total: number
  processed: number
  currentFile: string
}

export interface PhotoImportResult {
  imported: PhotoItem[]
  skipped: Array<{ path: string; reason: string }>
}

export interface ReverseGeocodeResult {
  placeName: string
  country?: string
  city?: string
  displayName: string
}

export interface GeocodeSearchItem {
  placeName: string
  displayName: string
  lat: number
  lng: number
  country?: string
  city?: string
}

export interface ProjectSaveResult {
  canceled: boolean
  filePath?: string
  savedAt?: string
}

export interface ProjectOpenResult {
  canceled: boolean
  filePath?: string
  project?: TourProject
  missingPhotoIds?: string[]
  regeneratedCount?: number
}

export interface ProjectRelinkFolderResult {
  canceled: boolean
  folderPath?: string
  updatedPhotos?: Record<string, PhotoItem>
  relinkedIds?: string[]
  remainingMissingIds?: string[]
}

export interface ProjectRelinkFileResult {
  canceled: boolean
  updatedPhoto?: PhotoItem
}

export interface TourRecapAPI {
  app: {
    getVersion: () => Promise<string>
    setTitle: (title: string) => Promise<void>
  }
  settings: {
    get: () => Promise<AppSettings>
    set: (patch: Partial<AppSettings>) => Promise<AppSettings>
  }
  project: {
    save: (payload: {
      project: TourProject
      filePath?: string | null
      saveAs?: boolean
    }) => Promise<ProjectSaveResult>
    open: (filePath?: string | null) => Promise<ProjectOpenResult>
    relinkFolder: (payload: {
      photos: Record<string, PhotoItem>
      missingPhotoIds: string[]
    }) => Promise<ProjectRelinkFolderResult>
    relinkFile: (payload: { photo: PhotoItem }) => Promise<ProjectRelinkFileResult>
  }
  photos: {
    pickFiles: () => Promise<string[]>
    pickFolder: () => Promise<string[]>
    importPaths: (paths: string[]) => Promise<PhotoImportResult>
    getPathForFile: (file: File) => string
    onImportProgress: (callback: (progress: PhotoImportProgress) => void) => () => void
  }
  geocode: {
    reverse: (lat: number, lng: number) => Promise<ReverseGeocodeResult | null>
    search: (query: string) => Promise<GeocodeSearchItem[]>
  }
  export: {
    pickOutputPath: (payload: { defaultFileName: string }) => Promise<{
      canceled: boolean
      filePath?: string
    }>
    detectEncoders: () => Promise<ExportEncoderOption[]>
    start: (payload: { project: TourProject; config: ExportConfig }) => Promise<ExportResult>
    cancel: () => Promise<void>
    revealInFolder: (filePath: string) => Promise<void>
    onProgress: (callback: (progress: ExportProgress) => void) => () => void
    onCanvasInit: (callback: (payload: ExportInitPayload) => void) => () => void
    notifyCanvasReady: (payload: { ok: boolean; error?: string }) => void
    onSeekFrame: (callback: (payload: ExportSeekFramePayload) => void) => () => void
    notifyFrameReady: (payload: ExportSeekAckPayload) => void
  }
}
