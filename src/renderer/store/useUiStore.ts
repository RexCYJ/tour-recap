import { create } from 'zustand'
import type { PhotoImportProgress } from '@shared/types/ipc'

export interface CameraTelemetry {
  lng: number
  lat: number
  zoom: number
  pitch: number
}

export type CameraControlMode = 'timeline' | 'free'

export type MapPickMode =
  | { kind: 'assign-photo'; photoId: string }
  | { kind: 'assign-photos-batch'; photoIds: string[] }
  | { kind: 'move-node'; nodeId: string }
  | { kind: 'move-nodes-batch'; nodeIds: string[] }
  | { kind: 'add-waypoint' }
  | null

interface UiState {
  sidebarCollapsed: boolean
  canvasEditorCollapsed: boolean
  sidebarTab: 'timeline' | 'pending'
  settingsOpen: boolean
  relinkModalOpen: boolean
  exportModalOpen: boolean
  isPlaying: boolean
  currentTimeSec: number
  cameraControlMode: CameraControlMode
  cameraTelemetry: CameraTelemetry
  toastMessage: string | null
  selectedNodeId: string | null
  selectedNodeIds: string[]
  selectedSegmentIds: string[]
  selectedPendingPhotoIds: string[]
  expandedNodeId: string | null
  activePendingPhotoId: string | null
  mapPickMode: MapPickMode
  isImporting: boolean
  importProgress: PhotoImportProgress | null
  geocodingNodeIds: Record<string, boolean>
  mapFocusRequest: { lng: number; lat: number; zoom?: number; nonce: number } | null
  mapFitBoundsNonce: number
  toggleSidebar: () => void
  toggleCanvasEditor: () => void
  setSidebarTab: (tab: 'timeline' | 'pending') => void
  setSettingsOpen: (open: boolean) => void
  setRelinkModalOpen: (open: boolean) => void
  setExportModalOpen: (open: boolean) => void
  setIsPlaying: (playing: boolean) => void
  setCurrentTimeSec: (sec: number) => void
  setCameraControlMode: (mode: CameraControlMode) => void
  seekToTime: (sec: number, options?: { pause?: boolean }) => void
  setCameraTelemetry: (telemetry: CameraTelemetry) => void
  showToast: (message: string) => void
  setSelectedNodeId: (nodeId: string | null) => void
  selectSingleNode: (nodeId: string | null) => void
  toggleNodeSelection: (nodeId: string) => void
  selectAllNodes: (nodeIds: string[]) => void
  toggleSegmentSelection: (segmentId: string) => void
  selectAllSegments: (segmentIds: string[]) => void
  togglePendingPhotoSelection: (photoId: string) => void
  selectAllPendingPhotos: (photoIds: string[]) => void
  clearMultiSelection: () => void
  pruneSelections: (
    validNodeIds: Set<string>,
    validSegmentIds: Set<string>,
    validPendingPhotoIds: Set<string>
  ) => void
  setExpandedNodeId: (nodeId: string | null) => void
  setActivePendingPhotoId: (photoId: string | null) => void
  setMapPickMode: (mode: MapPickMode) => void
  setIsImporting: (importing: boolean) => void
  setImportProgress: (progress: PhotoImportProgress | null) => void
  setNodeGeocoding: (nodeId: string, active: boolean) => void
  requestMapFocus: (lng: number, lat: number, zoom?: number) => void
  requestMapFitBounds: () => void
  resetSelectionState: () => void
}

let toastTimer: ReturnType<typeof setTimeout> | null = null

export const useUiStore = create<UiState>((set, get) => ({
  sidebarCollapsed: false,
  canvasEditorCollapsed: false,
  sidebarTab: 'timeline',
  settingsOpen: false,
  relinkModalOpen: false,
  exportModalOpen: false,
  isPlaying: false,
  currentTimeSec: 0,
  cameraControlMode: 'free',
  cameraTelemetry: {
    lng: 121.5654,
    lat: 25.033,
    zoom: 2.4,
    pitch: 0
  },
  toastMessage: null,
  selectedNodeId: null,
  selectedNodeIds: [],
  selectedSegmentIds: [],
  selectedPendingPhotoIds: [],
  expandedNodeId: null,
  activePendingPhotoId: null,
  mapPickMode: null,
  isImporting: false,
  importProgress: null,
  geocodingNodeIds: {},
  mapFocusRequest: null,
  mapFitBoundsNonce: 0,

  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  toggleCanvasEditor: () =>
    set((state) => ({ canvasEditorCollapsed: !state.canvasEditorCollapsed })),
  setSidebarTab: (sidebarTab) => set({ sidebarTab }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setRelinkModalOpen: (relinkModalOpen) => set({ relinkModalOpen }),
  setExportModalOpen: (exportModalOpen) => set({ exportModalOpen }),
  setIsPlaying: (isPlaying) =>
    set((state) => ({
      isPlaying,
      cameraControlMode: isPlaying ? 'timeline' : state.cameraControlMode,
      mapPickMode: isPlaying ? null : state.mapPickMode
    })),
  setCurrentTimeSec: (currentTimeSec) => set({ currentTimeSec }),
  setCameraControlMode: (cameraControlMode) => set({ cameraControlMode }),
  seekToTime: (sec, options) =>
    set((state) => ({
      currentTimeSec: Math.max(0, sec),
      cameraControlMode: 'timeline',
      mapPickMode: null,
      isPlaying: options?.pause ? false : state.isPlaying
    })),
  setCameraTelemetry: (cameraTelemetry) => set({ cameraTelemetry }),

  showToast: (message) => {
    if (toastTimer) {
      clearTimeout(toastTimer)
    }
    set({ toastMessage: message })
    toastTimer = setTimeout(() => {
      set({ toastMessage: null })
      toastTimer = null
    }, 3200)
  },

  setSelectedNodeId: (nodeId) =>
    set((state) => ({
      selectedNodeId: nodeId,
      selectedNodeIds: nodeId ? [nodeId] : [],
      selectedSegmentIds: nodeId ? [] : state.selectedSegmentIds
    })),

  selectSingleNode: (nodeId) =>
    set({
      selectedNodeId: nodeId,
      selectedNodeIds: nodeId ? [nodeId] : [],
      selectedSegmentIds: []
    }),

  toggleNodeSelection: (nodeId) =>
    set((state) => {
      const exists = state.selectedNodeIds.includes(nodeId)
      const nextIds = exists
        ? state.selectedNodeIds.filter((id) => id !== nodeId)
        : [...state.selectedNodeIds, nodeId]
      const nextPrimary = exists
        ? nextIds[nextIds.length - 1] ?? null
        : nodeId
      return {
        selectedNodeIds: nextIds,
        selectedNodeId: nextPrimary,
        selectedSegmentIds: []
      }
    }),

  selectAllNodes: (nodeIds) =>
    set({
      selectedNodeIds: nodeIds,
      selectedNodeId: nodeIds[0] ?? null,
      selectedSegmentIds: []
    }),

  toggleSegmentSelection: (segmentId) =>
    set((state) => {
      const exists = state.selectedSegmentIds.includes(segmentId)
      const nextIds = exists
        ? state.selectedSegmentIds.filter((id) => id !== segmentId)
        : [...state.selectedSegmentIds, segmentId]
      return {
        selectedSegmentIds: nextIds,
        selectedNodeIds: [],
        selectedNodeId: null
      }
    }),

  selectAllSegments: (segmentIds) =>
    set({
      selectedSegmentIds: segmentIds,
      selectedNodeIds: [],
      selectedNodeId: null
    }),

  togglePendingPhotoSelection: (photoId) =>
    set((state) => {
      const exists = state.selectedPendingPhotoIds.includes(photoId)
      const nextIds = exists
        ? state.selectedPendingPhotoIds.filter((id) => id !== photoId)
        : [...state.selectedPendingPhotoIds, photoId]
      return {
        selectedPendingPhotoIds: nextIds,
        activePendingPhotoId: exists
          ? nextIds[nextIds.length - 1] ?? null
          : photoId
      }
    }),

  selectAllPendingPhotos: (photoIds) =>
    set({
      selectedPendingPhotoIds: photoIds,
      activePendingPhotoId: photoIds[0] ?? null
    }),

  clearMultiSelection: () =>
    set({
      selectedNodeIds: [],
      selectedNodeId: null,
      selectedSegmentIds: [],
      selectedPendingPhotoIds: []
    }),

  pruneSelections: (validNodeIds, validSegmentIds, validPendingPhotoIds) =>
    set((state) => {
      const nextNodeIds = state.selectedNodeIds.filter((id) => validNodeIds.has(id))
      const nextPrimaryNodeId =
        state.selectedNodeId && validNodeIds.has(state.selectedNodeId)
          ? state.selectedNodeId
          : nextNodeIds[nextNodeIds.length - 1] ?? null
      const nextExpandedNodeId =
        state.expandedNodeId && validNodeIds.has(state.expandedNodeId)
          ? state.expandedNodeId
          : null
      const nextSegmentIds = state.selectedSegmentIds.filter((id) => validSegmentIds.has(id))
      const nextPendingIds = state.selectedPendingPhotoIds.filter((id) =>
        validPendingPhotoIds.has(id)
      )
      const nextActivePending =
        state.activePendingPhotoId && validPendingPhotoIds.has(state.activePendingPhotoId)
          ? state.activePendingPhotoId
          : nextPendingIds[nextPendingIds.length - 1] ?? null

      let nextPickMode = state.mapPickMode
      if (nextPickMode?.kind === 'move-node' && !validNodeIds.has(nextPickMode.nodeId)) {
        nextPickMode = null
      } else if (nextPickMode?.kind === 'move-nodes-batch') {
        const remaining = nextPickMode.nodeIds.filter((id) => validNodeIds.has(id))
        nextPickMode = remaining.length > 0 ? { kind: 'move-nodes-batch', nodeIds: remaining } : null
      } else if (
        nextPickMode?.kind === 'assign-photo' &&
        !validPendingPhotoIds.has(nextPickMode.photoId)
      ) {
        nextPickMode = null
      } else if (nextPickMode?.kind === 'assign-photos-batch') {
        const remaining = nextPickMode.photoIds.filter((id) => validPendingPhotoIds.has(id))
        nextPickMode =
          remaining.length > 0 ? { kind: 'assign-photos-batch', photoIds: remaining } : null
      }

      return {
        selectedNodeId: nextPrimaryNodeId,
        selectedNodeIds: nextNodeIds,
        expandedNodeId: nextExpandedNodeId,
        selectedSegmentIds: nextSegmentIds,
        selectedPendingPhotoIds: nextPendingIds,
        activePendingPhotoId: nextActivePending,
        mapPickMode: nextPickMode
      }
    }),

  setExpandedNodeId: (expandedNodeId) => set({ expandedNodeId }),
  setActivePendingPhotoId: (activePendingPhotoId) => set({ activePendingPhotoId }),
  setMapPickMode: (mapPickMode) =>
    set((state) => ({
      mapPickMode,
      isPlaying: mapPickMode ? false : state.isPlaying,
      cameraControlMode: mapPickMode ? 'free' : state.cameraControlMode
    })),

  setIsImporting: (isImporting) =>
    set((state) => ({
      isImporting,
      importProgress: isImporting ? state.importProgress : null
    })),

  setImportProgress: (importProgress) => {
    if (importProgress !== null && !get().isImporting) {
      return
    }
    set({ importProgress })
  },

  setNodeGeocoding: (nodeId, active) =>
    set((state) => {
      const next = { ...state.geocodingNodeIds }
      if (active) {
        next[nodeId] = true
      } else {
        delete next[nodeId]
      }
      return { geocodingNodeIds: next }
    }),

  requestMapFocus: (lng, lat, zoom) =>
    set((state) => ({
      isPlaying: false,
      cameraControlMode: 'free',
      mapFocusRequest: {
        lng,
        lat,
        zoom,
        nonce: (state.mapFocusRequest?.nonce ?? 0) + 1
      }
    })),

  requestMapFitBounds: () =>
    set((state) => ({
      isPlaying: false,
      cameraControlMode: 'free',
      mapFitBoundsNonce: state.mapFitBoundsNonce + 1
    })),

  resetSelectionState: () =>
    set({
      selectedNodeId: null,
      selectedNodeIds: [],
      selectedSegmentIds: [],
      selectedPendingPhotoIds: [],
      expandedNodeId: null,
      activePendingPhotoId: null,
      mapPickMode: null,
      isPlaying: false,
      currentTimeSec: 0,
      cameraControlMode: 'free'
    })
}))
