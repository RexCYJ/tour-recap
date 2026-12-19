import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  ExportConfig,
  ExportInitPayload,
  ExportProgress,
  ExportSeekAckPayload,
  ExportSeekFramePayload
} from '@shared/types/export'
import type { PhotoImportProgress, TourRecapAPI } from '@shared/types/ipc'
import type { AppSettings, PhotoItem, TourProject } from '@shared/types/project'

const api: TourRecapAPI = {
  app: {
    getVersion: () => ipcRenderer.invoke('app:get-version'),
    setTitle: (title: string) => ipcRenderer.invoke('app:set-title', title)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:set', patch)
  },
  project: {
    save: (payload: { project: TourProject; filePath?: string | null; saveAs?: boolean }) =>
      ipcRenderer.invoke('project:save', payload),
    open: (filePath?: string | null) => ipcRenderer.invoke('project:open', filePath),
    relinkFolder: (payload: { photos: Record<string, PhotoItem>; missingPhotoIds: string[] }) =>
      ipcRenderer.invoke('project:relink-folder', payload),
    relinkFile: (payload: { photo: PhotoItem }) =>
      ipcRenderer.invoke('project:relink-file', payload)
  },
  photos: {
    pickFiles: () => ipcRenderer.invoke('photos:pick-files'),
    pickFolder: () => ipcRenderer.invoke('photos:pick-folder'),
    importPaths: (paths: string[]) => ipcRenderer.invoke('photos:import-paths', paths),
    getPathForFile: (file: File) => webUtils.getPathForFile(file),
    onImportProgress: (callback: (progress: PhotoImportProgress) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, progress: PhotoImportProgress) => {
        callback(progress)
      }
      ipcRenderer.on('photos:import-progress', listener)
      return () => {
        ipcRenderer.removeListener('photos:import-progress', listener)
      }
    }
  },
  geocode: {
    reverse: (lat: number, lng: number) => ipcRenderer.invoke('geocode:reverse', lat, lng),
    search: (query: string) => ipcRenderer.invoke('geocode:search', query)
  },
  export: {
    pickOutputPath: (payload: { defaultFileName: string }) =>
      ipcRenderer.invoke('export:pick-output-path', payload),
    detectEncoders: () => ipcRenderer.invoke('export:detect-encoders'),
    start: (payload: { project: TourProject; config: ExportConfig }) =>
      ipcRenderer.invoke('export:start', payload),
    cancel: () => ipcRenderer.invoke('export:cancel'),
    revealInFolder: (filePath: string) => ipcRenderer.invoke('export:reveal-in-folder', filePath),
    onProgress: (callback: (progress: ExportProgress) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, progress: ExportProgress) => {
        callback(progress)
      }
      ipcRenderer.on('export:progress', listener)
      return () => {
        ipcRenderer.removeListener('export:progress', listener)
      }
    },
    onCanvasInit: (callback: (payload: ExportInitPayload) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: ExportInitPayload) => {
        callback(payload)
      }
      ipcRenderer.on('export:canvas-init', listener)
      return () => {
        ipcRenderer.removeListener('export:canvas-init', listener)
      }
    },
    notifyCanvasReady: (payload: { ok: boolean; error?: string }) => {
      ipcRenderer.send('export:canvas-ready', payload)
    },
    onSeekFrame: (callback: (payload: ExportSeekFramePayload) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: ExportSeekFramePayload) => {
        callback(payload)
      }
      ipcRenderer.on('export:seek-frame', listener)
      return () => {
        ipcRenderer.removeListener('export:seek-frame', listener)
      }
    },
    notifyFrameReady: (payload: ExportSeekAckPayload) => {
      ipcRenderer.send('export:frame-ready', payload)
    }
  }
}

contextBridge.exposeInMainWorld('tourRecapAPI', api)
