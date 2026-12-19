import { create } from 'zustand'
import { createEmptyProject } from '@shared/constants/defaults'
import { getAspectKey } from '@shared/constants/resolutions'
import { resolveValidPhotoPosition } from '@shared/engine/canvasLayout'
import type { ReverseGeocodeResult } from '@shared/types/ipc'
import type {
  AspectRatio,
  GeoPoint,
  MapSettings,
  Orientation,
  OverlayFontSize,
  PhotoCardPosition,
  PhotoCardSize,
  PhotoItem,
  ProjectionMode,
  RouteSegment,
  ThemeId,
  TourProject
} from '@shared/types/project'
import {
  mergeLocatedPhotosIntoTimeline,
  reclusterAllPhotos,
  reconcileSegments,
  sortNodesChronologically
} from '@shared/utils/clustering'
import { computeCentroid, computeClusterRadiusMeters } from '@shared/utils/geo'
import {
  applyProjectSnapshot,
  createProjectSnapshot,
  DEFAULT_MAX_UNDO_STEPS,
  popHistoryEntry,
  pushHistoryEntry,
  type HistoryEntry
} from '@shared/utils/projectHistory'
import { computeDefaultDwellSec } from '@shared/utils/timelineDuration'
import { createPhase3DemoItinerary } from '@shared/utils/demoItinerary'
import {
  addWaypointNode,
  deleteNodesBatchOp,
  deleteTimelineNode,
  extractPhotoFromNode as extractPhotoOp,
  getOriginalNodeCoordinate,
  reorderPhotoInNode as reorderPhotoOp,
  resetNodesCoordinateBatchOp,
  updateNodesBatchOp,
  updateSegmentsBatchOp,
  type BatchNodePatch
} from '@shared/utils/timelineOps'

function normalizePathKey(p: string): string {
  return p.trim().replace(/\\/g, '/').toLowerCase()
}

interface ImportPhotosSummary {
  addedCount: number
  duplicateCount: number
  pendingCount: number
  newNodeIds: string[]
}

interface ProjectState {
  project: TourProject
  currentFilePath: string | null
  isDirty: boolean
  past: HistoryEntry[]
  maxHistorySteps: number
  setProjectName: (name: string) => void
  loadProject: (project: TourProject, filePath: string | null) => void
  markSaved: (filePath: string, savedAt: string) => void
  applyRelinkedPhotos: (updatedPhotos: Record<string, PhotoItem>) => void
  setProjection: (projection: ProjectionMode) => void
  setAspectRatio: (aspectRatio: AspectRatio) => void
  setOrientation: (orientation: Orientation) => void
  setTheme: (theme: ThemeId) => void
  setMapStyleUrl: (styleUrl: string) => void
  setMapSettings: (patch: Partial<MapSettings>) => void
  setGlobalSpeedMultiplier: (multiplier: number, historyGroupKey?: string) => void
  setShowHud: (showHud: boolean) => void
  setShowAttribution: (showAttribution: boolean) => void
  setPhotoCardSize: (size: PhotoCardSize) => void
  setPhotoCardPosition: (position: PhotoCardPosition) => void
  setFontSize: (fontSize: OverlayFontSize) => void
  scaleTimelineSpeedProportionally: (speedFactor: number, includeDwell: boolean) => void
  bakeGlobalSpeedToTimeline: (includeDwell: boolean) => void
  newProject: (styleUrl?: string) => void
  undo: () => { undone: boolean; label?: string }
  clearHistory: () => void
  importPhotos: (importedPhotos: PhotoItem[]) => ImportPhotosSummary
  assignPhotoLocation: (
    photoId: string,
    coordinate: GeoPoint,
    placeInfo?: { placeName: string; country?: string; city?: string }
  ) => { affectedNodeIds: string[] }
  assignPhotosLocationBatch: (
    photoIds: string[],
    coordinate: GeoPoint,
    placeInfo?: { placeName: string; country?: string; city?: string }
  ) => { affectedNodeIds: string[] }
  updatePhotoTimestamp: (photoId: string, isoTimestamp: string) => void
  updatePhotosTimestampBatch: (photoIds: string[], isoTimestamp: string) => void
  togglePhotoHidden: (photoId: string) => void
  deletePhoto: (photoId: string) => void
  deletePhotosBatch: (photoIds: string[]) => void
  updateNodePlaceName: (
    nodeId: string,
    placeName: string,
    options?: { isCustom?: boolean; country?: string; city?: string }
  ) => void
  applyGeocodeResultToNode: (nodeId: string, result: ReverseGeocodeResult) => void
  updateNodeTimestamp: (nodeId: string, isoTimestamp: string) => void
  updateNodeCoordinate: (nodeId: string, coordinate: GeoPoint) => void
  resetNodeCoordinateToOriginal: (nodeId: string) => GeoPoint | null
  updateNodeDwellDuration: (nodeId: string, dwellDurationSec: number) => void
  reorderPhotoInNode: (nodeId: string, fromIndex: number, toIndex: number) => void
  extractPhotoFromNode: (nodeId: string, photoId: string) => string | null
  addWaypoint: (params: {
    coordinate: GeoPoint
    timestamp: string
    placeName?: string
    isCustomPlaceName?: boolean
    country?: string
    city?: string
  }) => string
  deleteNode: (nodeId: string) => void
  updateNodesBatch: (
    nodeIds: string[],
    patch: BatchNodePatch,
    label?: string,
    historyGroupKey?: string
  ) => void
  resetNodesCoordinateBatch: (nodeIds: string[]) => string[]
  deleteNodesBatch: (nodeIds: string[]) => void
  updateSegment: (
    segmentId: string,
    patch: Partial<Pick<RouteSegment, 'transportMode' | 'durationSec' | 'speedMultiplier'>>,
    historyGroupKey?: string
  ) => void
  updateSegmentsBatch: (
    segmentIds: string[],
    patch: Partial<Pick<RouteSegment, 'transportMode' | 'durationSec' | 'speedMultiplier'>>,
    historyGroupKey?: string
  ) => void
  reclusterTimeline: () => string[]
  loadDemoItinerary: () => void
}

function recordPast(
  state: Pick<ProjectState, 'project' | 'past' | 'maxHistorySteps'>,
  label: string,
  groupKey?: string
): HistoryEntry[] {
  return pushHistoryEntry(
    state.past,
    {
      snapshot: createProjectSnapshot(state.project),
      label,
      groupKey,
      timestampMs: Date.now()
    },
    state.maxHistorySteps
  )
}

export const useProjectStore = create<ProjectState>((rawSet, get) => {
  // Automatically mark project dirty whenever an edit records an undo entry
  const set: typeof rawSet = (partial, replace) => {
    if (typeof partial === 'function') {
      rawSet((state) => {
        const next = partial(state)
        if (!next || next === state) return next
        if ('past' in next && !('isDirty' in next)) {
          return { ...next, isDirty: true }
        }
        return next
      }, replace as false)
      return
    }
    if (partial && 'past' in partial && !('isDirty' in partial)) {
      rawSet({ ...partial, isDirty: true }, replace as false)
      return
    }
    rawSet(partial, replace as false)
  }

  return {
  project: createEmptyProject(),
  currentFilePath: null,
  isDirty: false,
  past: [],
  maxHistorySteps: DEFAULT_MAX_UNDO_STEPS,

  setProjectName: (name) =>
    set((state) => ({
      isDirty: true,
      past: recordPast(state, '重新命名專案'),
      project: {
        ...state.project,
        name: name.trim() || '未命名旅遊專案',
        updatedAt: new Date().toISOString()
      }
    })),

  loadProject: (project, filePath) =>
    set({
      project,
      currentFilePath: filePath,
      isDirty: false,
      past: []
    }),

  markSaved: (filePath, savedAt) =>
    set((state) => ({
      currentFilePath: filePath,
      isDirty: false,
      project: {
        ...state.project,
        updatedAt: savedAt
      }
    })),

  applyRelinkedPhotos: (updatedPhotos) =>
    set((state) => {
      const ids = Object.keys(updatedPhotos)
      if (ids.length === 0) return state
      return {
        isDirty: true,
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          photos: {
            ...state.project.photos,
            ...updatedPhotos
          }
        }
      }
    }),

  setProjection: (projection) =>
    set((state) => ({
      past: recordPast(state, '切換地圖投影'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        canvas: { ...state.project.canvas, projection }
      }
    })),

  setAspectRatio: (aspectRatio) =>
    set((state) => {
      const nextAspectKey = getAspectKey(aspectRatio, state.project.canvas.orientation)
      const nextPosition = resolveValidPhotoPosition(
        nextAspectKey,
        state.project.canvas.photoCardSize,
        state.project.canvas.photoCardPosition
      )
      return {
        past: recordPast(state, '切換畫面比例'),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          canvas: {
            ...state.project.canvas,
            aspectRatio,
            photoCardPosition: nextPosition
          }
        }
      }
    }),

  setOrientation: (orientation) =>
    set((state) => {
      const nextAspectKey = getAspectKey(state.project.canvas.aspectRatio, orientation)
      const nextPosition = resolveValidPhotoPosition(
        nextAspectKey,
        state.project.canvas.photoCardSize,
        state.project.canvas.photoCardPosition
      )
      return {
        past: recordPast(state, '切換畫面方向'),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          canvas: {
            ...state.project.canvas,
            orientation,
            photoCardPosition: nextPosition
          }
        }
      }
    }),

  setTheme: (theme) =>
    set((state) => ({
      past: recordPast(state, '切換視覺風格'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        canvas: { ...state.project.canvas, theme }
      }
    })),

  setMapStyleUrl: (styleUrl) =>
    set((state) => ({
      past: recordPast(state, '變更底圖樣式'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        map: { ...state.project.map, styleUrl }
      }
    })),

  setMapSettings: (patch) =>
    set((state) => ({
      past: recordPast(state, '更新群組與地圖設定'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        map: { ...state.project.map, ...patch }
      }
    })),

  setGlobalSpeedMultiplier: (multiplier, historyGroupKey) =>
    set((state) => {
      const clamped = Number(Math.max(0.5, Math.min(2.0, multiplier)).toFixed(1))
      return {
        past: recordPast(state, '調整全域播放倍速', historyGroupKey),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          canvas: { ...state.project.canvas, globalSpeedMultiplier: clamped }
        }
      }
    }),

  setShowHud: (showHud) =>
    set((state) => ({
      past: recordPast(state, showHud ? '顯示移動資訊欄' : '隱藏移動資訊欄'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        canvas: { ...state.project.canvas, showHud }
      }
    })),

  setShowAttribution: (showAttribution) =>
    set((state) => ({
      past: recordPast(state, showAttribution ? '顯示地圖版權浮水印' : '隱藏地圖版權浮水印'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        canvas: { ...state.project.canvas, showAttribution }
      }
    })),

  setPhotoCardSize: (photoCardSize) =>
    set((state) => {
      const aspectKey = getAspectKey(
        state.project.canvas.aspectRatio,
        state.project.canvas.orientation
      )
      const nextPosition = resolveValidPhotoPosition(
        aspectKey,
        photoCardSize,
        state.project.canvas.photoCardPosition
      )
      return {
        past: recordPast(state, `調整圖片大小 (${photoCardSize})`),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          canvas: {
            ...state.project.canvas,
            photoCardSize,
            photoCardPosition: nextPosition
          }
        }
      }
    }),

  setPhotoCardPosition: (photoCardPosition) =>
    set((state) => {
      const aspectKey = getAspectKey(
        state.project.canvas.aspectRatio,
        state.project.canvas.orientation
      )
      const validPos = resolveValidPhotoPosition(
        aspectKey,
        state.project.canvas.photoCardSize,
        photoCardPosition
      )
      return {
        past: recordPast(state, '調整圖片位置'),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          canvas: { ...state.project.canvas, photoCardPosition: validPos }
        }
      }
    }),

  setFontSize: (fontSize) =>
    set((state) => ({
      past: recordPast(state, `調整字體大小 (${fontSize})`),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        canvas: { ...state.project.canvas, fontSize }
      }
    })),

  scaleTimelineSpeedProportionally: (speedFactor, includeDwell) =>
    set((state) => {
      const factor = Math.max(0.5, Math.min(2.0, speedFactor))
      if (Math.abs(factor - 1.0) < 1e-4) return state

      const scaleSec = (sec: number): number =>
        Number(Math.max(0.5, Math.min(30, sec / factor)).toFixed(1))

      return {
        past: recordPast(state, `等比例調整整體時間軸速度 (${factor.toFixed(1)}x)`),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          nodes: includeDwell
            ? state.project.nodes.map((node) => ({
                ...node,
                dwellDurationSec: scaleSec(node.dwellDurationSec)
              }))
            : state.project.nodes,
          segments: state.project.segments.map((seg) => ({
            ...seg,
            durationSec: scaleSec(seg.durationSec)
          }))
        }
      }
    }),

  bakeGlobalSpeedToTimeline: (includeDwell) =>
    set((state) => {
      const factor = Math.max(0.5, Math.min(2.0, state.project.canvas.globalSpeedMultiplier))
      if (Math.abs(factor - 1.0) < 1e-4) return state

      const scaleSec = (sec: number): number =>
        Number(Math.max(0.5, Math.min(30, sec / factor)).toFixed(1))

      return {
        past: recordPast(state, `將整體倍速 (${factor.toFixed(1)}x) 寫入時間軸各區段`),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          canvas: {
            ...state.project.canvas,
            globalSpeedMultiplier: 1.0
          },
          nodes: includeDwell
            ? state.project.nodes.map((node) => ({
                ...node,
                dwellDurationSec: scaleSec(node.dwellDurationSec)
              }))
            : state.project.nodes,
          segments: state.project.segments.map((seg) => ({
            ...seg,
            durationSec: scaleSec(seg.durationSec)
          }))
        }
      }
    }),

  newProject: (styleUrl) =>
    set((state) => ({
      currentFilePath: null,
      isDirty: false,
      past: [],
      project: createEmptyProject(styleUrl ?? state.project.map.styleUrl)
    })),

  undo: () => {
    const state = get()
    const { entry, remaining } = popHistoryEntry(state.past)
    if (!entry) {
      return { undone: false }
    }
    set({
      past: remaining,
      project: applyProjectSnapshot(state.project, entry.snapshot)
    })
    return { undone: true, label: entry.label }
  },

  clearHistory: () => set({ past: [] }),

  importPhotos: (importedPhotos) => {
    const state = get()
    const existingPaths = new Set(
      Object.values(state.project.photos).map((p) => normalizePathKey(p.sourcePath))
    )

    const nextPhotos: Record<string, PhotoItem> = { ...state.project.photos }
    const addedLocatedIds: string[] = []
    let addedCount = 0
    let duplicateCount = 0
    let pendingCount = 0

    for (const photo of importedPhotos) {
      const key = normalizePathKey(photo.sourcePath)
      if (existingPaths.has(key)) {
        duplicateCount += 1
        continue
      }
      existingPaths.add(key)
      nextPhotos[photo.id] = photo
      addedCount += 1
      if (photo.gps !== null) {
        addedLocatedIds.push(photo.id)
      } else {
        pendingCount += 1
      }
    }

    if (addedCount === 0) {
      return { addedCount: 0, duplicateCount, pendingCount: 0, newNodeIds: [] }
    }

    const merged = mergeLocatedPhotosIntoTimeline(
      state.project.nodes,
      state.project.segments,
      nextPhotos,
      addedLocatedIds,
      {
        radiusMeters: state.project.map.clusteringRadiusMeters,
        maxGapMinutes: state.project.map.clusteringMaxGapMinutes
      }
    )

    set({
      past: recordPast(state, `匯入 ${addedCount} 張相片`),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        photos: nextPhotos,
        nodes: merged.nodes,
        segments: merged.segments
      }
    })

    return {
      addedCount,
      duplicateCount,
      pendingCount,
      newNodeIds: merged.affectedNodeIds
    }
  },

  assignPhotoLocation: (photoId, coordinate, placeInfo) => {
    return get().assignPhotosLocationBatch([photoId], coordinate, placeInfo)
  },

  assignPhotosLocationBatch: (photoIds, coordinate, placeInfo) => {
    const state = get()
    const validIds = photoIds.filter((id) => Boolean(state.project.photos[id]))
    if (validIds.length === 0) {
      return { affectedNodeIds: [] }
    }

    const nextPhotos: Record<string, PhotoItem> = { ...state.project.photos }
    for (const id of validIds) {
      nextPhotos[id] = {
        ...nextPhotos[id],
        gps: coordinate,
        gpsSource: 'manual'
      }
    }

    const merged = mergeLocatedPhotosIntoTimeline(
      state.project.nodes,
      state.project.segments,
      nextPhotos,
      validIds,
      {
        radiusMeters: state.project.map.clusteringRadiusMeters,
        maxGapMinutes: state.project.map.clusteringMaxGapMinutes
      }
    )

    const affectedSet = new Set(merged.affectedNodeIds)
    const nextNodes = placeInfo
      ? merged.nodes.map((node) =>
          affectedSet.has(node.id)
            ? {
                ...node,
                placeName: placeInfo.placeName,
                country: placeInfo.country,
                city: placeInfo.city,
                isCustomPlaceName: false
              }
            : node
        )
      : merged.nodes

    set({
      past: recordPast(
        state,
        validIds.length > 1 ? `批次定位 ${validIds.length} 張相片` : '指定相片座標'
      ),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        photos: nextPhotos,
        nodes: nextNodes,
        segments: merged.segments
      }
    })

    return {
      affectedNodeIds: placeInfo ? [] : merged.affectedNodeIds
    }
  },

  updatePhotoTimestamp: (photoId, isoTimestamp) => {
    get().updatePhotosTimestampBatch([photoId], isoTimestamp)
  },

  updatePhotosTimestampBatch: (photoIds, isoTimestamp) =>
    set((state) => {
      const targetIds = new Set(photoIds.filter((id) => Boolean(state.project.photos[id])))
      if (targetIds.size === 0) return state

      const nextPhotos: Record<string, PhotoItem> = { ...state.project.photos }
      for (const id of targetIds) {
        nextPhotos[id] = {
          ...nextPhotos[id],
          capturedAt: isoTimestamp,
          timeSource: 'manual'
        }
      }

      const updatedNodes = state.project.nodes.map((node) => {
        if (!node.photoIds.some((pid) => targetIds.has(pid))) return node
        const sortedIds = [...node.photoIds].sort((a, b) => {
          const ta = Date.parse(nextPhotos[a]?.capturedAt ?? '') || 0
          const tb = Date.parse(nextPhotos[b]?.capturedAt ?? '') || 0
          return ta - tb
        })
        const earliestIso = nextPhotos[sortedIds[0]]?.capturedAt ?? node.timestamp
        return {
          ...node,
          photoIds: sortedIds,
          timestamp: earliestIso
        }
      })

      const sortedNodes = sortNodesChronologically(updatedNodes)
      const nextSegments = reconcileSegments(sortedNodes, state.project.segments)

      return {
        past: recordPast(
          state,
          targetIds.size > 1 ? `批次修改 ${targetIds.size} 張相片時間` : '修改相片時間'
        ),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          photos: nextPhotos,
          nodes: sortedNodes,
          segments: nextSegments
        }
      }
    }),

  togglePhotoHidden: (photoId) =>
    set((state) => {
      const photo = state.project.photos[photoId]
      if (!photo) return state

      const nextPhotos: Record<string, PhotoItem> = {
        ...state.project.photos,
        [photoId]: {
          ...photo,
          hidden: !photo.hidden
        }
      }

      const nextNodes = state.project.nodes.map((node) => {
        if (!node.photoIds.includes(photoId)) return node
        const visibleCount = node.photoIds.filter((id) => !nextPhotos[id]?.hidden).length
        return {
          ...node,
          dwellDurationSec: computeDefaultDwellSec(visibleCount)
        }
      })

      return {
        past: recordPast(state, photo.hidden ? '顯示相片' : '隱藏相片'),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          photos: nextPhotos,
          nodes: nextNodes
        }
      }
    }),

  deletePhoto: (photoId) => {
    get().deletePhotosBatch([photoId])
  },

  deletePhotosBatch: (photoIds) =>
    set((state) => {
      const targetSet = new Set(photoIds.filter((id) => Boolean(state.project.photos[id])))
      if (targetSet.size === 0) return state

      const nextPhotos = { ...state.project.photos }
      for (const id of targetSet) {
        delete nextPhotos[id]
      }

      let removedNode = false
      const workingNodes = state.project.nodes
        .map((node) => {
          if (!node.photoIds.some((id) => targetSet.has(id))) return node
          const remainingIds = node.photoIds.filter((id) => !targetSet.has(id))
          if (remainingIds.length === 0 && node.type === 'photo-cluster') {
            removedNode = true
            return null
          }
          const remainingPhotos = remainingIds
            .map((id) => nextPhotos[id])
            .filter((p): p is PhotoItem => Boolean(p))
          const points = remainingPhotos
            .map((p) => p.gps)
            .filter((g): g is GeoPoint => g !== null)
          const centroid = points.length > 0 ? computeCentroid(points) : node.coordinate
          const visibleCount = remainingPhotos.filter((p) => !p.hidden).length
          return {
            ...node,
            photoIds: remainingIds,
            timestamp: remainingPhotos[0]?.capturedAt ?? node.timestamp,
            coordinate: centroid,
            clusterRadiusMeters: computeClusterRadiusMeters(centroid, points),
            dwellDurationSec: computeDefaultDwellSec(visibleCount)
          }
        })
        .filter((n): n is NonNullable<typeof n> => n !== null)

      const sortedNodes = sortNodesChronologically(workingNodes)
      const nextSegments = removedNode
        ? reconcileSegments(sortedNodes, state.project.segments)
        : state.project.segments

      return {
        past: recordPast(
          state,
          targetSet.size > 1 ? `移除 ${targetSet.size} 張相片` : '移除相片'
        ),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          photos: nextPhotos,
          nodes: sortedNodes,
          segments: nextSegments
        }
      }
    }),

  updateNodePlaceName: (nodeId, placeName, options) =>
    set((state) => ({
      past: recordPast(state, '修改節點地名'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        nodes: state.project.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                placeName,
                isCustomPlaceName: options?.isCustom ?? true,
                country: options?.country !== undefined ? options.country : node.country,
                city: options?.city !== undefined ? options.city : node.city
              }
            : node
        )
      }
    })),

  applyGeocodeResultToNode: (nodeId, result) =>
    set((state) => {
      const target = state.project.nodes.find((n) => n.id === nodeId)
      if (!target || target.isCustomPlaceName) return state

      return {
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          nodes: state.project.nodes.map((node) =>
            node.id === nodeId
              ? {
                  ...node,
                  placeName: result.placeName,
                  country: result.country,
                  city: result.city,
                  isCustomPlaceName: false
                }
              : node
          )
        }
      }
    }),

  updateNodeTimestamp: (nodeId, isoTimestamp) =>
    set((state) => {
      let nextPhotos = state.project.photos
      const updatedNodes = state.project.nodes.map((node) => {
        if (node.id !== nodeId) return node
        if (node.type === 'photo-cluster' && node.photoIds.length === 1) {
          const singlePhoto = nextPhotos[node.photoIds[0]]
          if (singlePhoto) {
            nextPhotos = {
              ...nextPhotos,
              [singlePhoto.id]: {
                ...singlePhoto,
                capturedAt: isoTimestamp,
                timeSource: 'manual'
              }
            }
          }
        }
        return { ...node, timestamp: isoTimestamp }
      })

      const sortedNodes = sortNodesChronologically(updatedNodes)
      const nextSegments = reconcileSegments(sortedNodes, state.project.segments)

      return {
        past: recordPast(state, '修改節點時間'),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          photos: nextPhotos,
          nodes: sortedNodes,
          segments: nextSegments
        }
      }
    }),

  updateNodeCoordinate: (nodeId, coordinate) =>
    set((state) => ({
      past: recordPast(state, '修改節點座標'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        nodes: state.project.nodes.map((node) =>
          node.id === nodeId ? { ...node, coordinate } : node
        )
      }
    })),

  resetNodeCoordinateToOriginal: (nodeId) => {
    const state = get()
    const node = state.project.nodes.find((n) => n.id === nodeId)
    if (!node) return null

    const originalCoord = getOriginalNodeCoordinate(node, state.project.photos)
    if (!originalCoord) return null

    const points = node.photoIds
      .map((id) => state.project.photos[id]?.gps)
      .filter((gps): gps is GeoPoint => gps !== null && gps !== undefined)
    const clusterRadiusMeters = computeClusterRadiusMeters(originalCoord, points)

    set({
      past: recordPast(state, '復原節點地點'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        nodes: state.project.nodes.map((n) =>
          n.id === nodeId
            ? { ...n, coordinate: originalCoord, clusterRadiusMeters }
            : n
        )
      }
    })

    return originalCoord
  },

  updateNodeDwellDuration: (nodeId, dwellDurationSec) =>
    set((state) => {
      const clamped = Number(Math.max(0.5, Math.min(30, dwellDurationSec)).toFixed(1))
      return {
        past: recordPast(state, '調整節點停留秒數', `node-dwell:${nodeId}`),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          nodes: state.project.nodes.map((node) =>
            node.id === nodeId ? { ...node, dwellDurationSec: clamped } : node
          )
        }
      }
    }),

  reorderPhotoInNode: (nodeId, fromIndex, toIndex) =>
    set((state) => ({
      past: recordPast(state, '調整相片順序'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        nodes: reorderPhotoOp(state.project.nodes, nodeId, fromIndex, toIndex)
      }
    })),

  extractPhotoFromNode: (nodeId, photoId) => {
    const state = get()
    const result = extractPhotoOp(
      state.project.nodes,
      state.project.segments,
      state.project.photos,
      nodeId,
      photoId
    )
    if (!result.newNodeId) return null

    set({
      past: recordPast(state, '拆分相片為獨立節點'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        nodes: result.nodes,
        segments: result.segments
      }
    })
    return result.newNodeId
  },

  addWaypoint: (params) => {
    const state = get()
    const result = addWaypointNode(state.project.nodes, state.project.segments, params)
    set({
      past: recordPast(state, '新增途經點'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        nodes: result.nodes,
        segments: result.segments
      }
    })
    return result.newNodeId
  },

  deleteNode: (nodeId) =>
    set((state) => {
      const result = deleteTimelineNode(
        state.project.nodes,
        state.project.segments,
        state.project.photos,
        nodeId
      )
      return {
        past: recordPast(state, '刪除節點'),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          nodes: result.nodes,
          segments: result.segments,
          photos: result.photos
        }
      }
    }),

  updateNodesBatch: (nodeIds, patch, label = '批次編輯節點', historyGroupKey) =>
    set((state) => {
      const result = updateNodesBatchOp(
        state.project.nodes,
        state.project.segments,
        state.project.photos,
        nodeIds,
        patch
      )
      return {
        past: recordPast(state, label, historyGroupKey),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          nodes: result.nodes,
          segments: result.segments,
          photos: result.photos
        }
      }
    }),

  resetNodesCoordinateBatch: (nodeIds) => {
    const state = get()
    const result = resetNodesCoordinateBatchOp(
      state.project.nodes,
      state.project.photos,
      nodeIds
    )
    if (result.restoredNodeIds.length === 0) return []

    set({
      past: recordPast(state, `批次復原 ${result.restoredNodeIds.length} 個節點地點`),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        nodes: result.nodes
      }
    })
    return result.restoredNodeIds
  },

  deleteNodesBatch: (nodeIds) =>
    set((state) => {
      const result = deleteNodesBatchOp(
        state.project.nodes,
        state.project.segments,
        state.project.photos,
        nodeIds
      )
      return {
        past: recordPast(state, `批次刪除 ${nodeIds.length} 個節點`),
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          nodes: result.nodes,
          segments: result.segments,
          photos: result.photos
        }
      }
    }),

  updateSegment: (segmentId, patch, historyGroupKey) =>
    set((state) => ({
      past: recordPast(state, '調整移動方式與速度', historyGroupKey),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        segments: state.project.segments.map((seg) => {
          if (seg.id !== segmentId) return seg
          return {
            ...seg,
            transportMode: patch.transportMode ?? seg.transportMode,
            durationSec:
              patch.durationSec !== undefined
                ? Number(Math.max(0.5, Math.min(30, patch.durationSec)).toFixed(1))
                : seg.durationSec,
            speedMultiplier:
              patch.speedMultiplier !== undefined
                ? Number(Math.max(0.25, Math.min(4.0, patch.speedMultiplier)).toFixed(2))
                : seg.speedMultiplier
          }
        })
      }
    })),

  updateSegmentsBatch: (segmentIds, patch, historyGroupKey) =>
    set((state) => ({
      past: recordPast(state, `批次調整 ${segmentIds.length} 個移動方式`, historyGroupKey),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        segments: updateSegmentsBatchOp(state.project.segments, segmentIds, patch)
      }
    })),

  reclusterTimeline: () => {
    const state = get()
    const result = reclusterAllPhotos(
      state.project.nodes,
      state.project.segments,
      state.project.photos,
      {
        radiusMeters: state.project.map.clusteringRadiusMeters,
        maxGapMinutes: state.project.map.clusteringMaxGapMinutes
      }
    )
    set({
      past: recordPast(state, '重新分組時間軸'),
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        nodes: result.nodes,
        segments: result.segments
      }
    })
    return result.nodesNeedingGeocode
  },

  loadDemoItinerary: () =>
    set((state) => {
      const demo = createPhase3DemoItinerary()
      return {
        past: recordPast(state, '載入示範路線'),
        project: {
          ...state.project,
          name: demo.name,
          updatedAt: new Date().toISOString(),
          photos: {},
          nodes: demo.nodes,
          segments: demo.segments
        }
      }
    })
  }
})
