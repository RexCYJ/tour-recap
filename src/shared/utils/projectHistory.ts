import type {
  CanvasSettings,
  MapSettings,
  PhotoItem,
  RouteSegment,
  TimelineNode,
  TourProject
} from '../types/project'

export const DEFAULT_MAX_UNDO_STEPS = 20

export interface ProjectSnapshot {
  name: string
  photos: Record<string, PhotoItem>
  nodes: TimelineNode[]
  segments: RouteSegment[]
  canvas: CanvasSettings
  map: MapSettings
}

export interface HistoryEntry {
  snapshot: ProjectSnapshot
  label: string
  groupKey?: string
  timestampMs: number
}

export function createProjectSnapshot(project: TourProject): ProjectSnapshot {
  return {
    name: project.name,
    photos: structuredClone(project.photos),
    nodes: structuredClone(project.nodes),
    segments: structuredClone(project.segments),
    canvas: { ...project.canvas },
    map: { ...project.map }
  }
}

export function applyProjectSnapshot(
  project: TourProject,
  snapshot: ProjectSnapshot
): TourProject {
  return {
    ...project,
    name: snapshot.name,
    updatedAt: new Date().toISOString(),
    photos: structuredClone(snapshot.photos),
    nodes: structuredClone(snapshot.nodes),
    segments: structuredClone(snapshot.segments),
    canvas: { ...snapshot.canvas },
    map: { ...snapshot.map }
  }
}

export function pushHistoryEntry(
  past: HistoryEntry[],
  entry: HistoryEntry,
  maxSteps: number = DEFAULT_MAX_UNDO_STEPS,
  coalesceWindowMs: number = 700
): HistoryEntry[] {
  const limit = Math.max(1, maxSteps)
  const last = past[past.length - 1]

  if (
    last &&
    entry.groupKey &&
    last.groupKey === entry.groupKey &&
    entry.timestampMs - last.timestampMs <= coalesceWindowMs
  ) {
    const next = past.slice(0, -1)
    next.push({
      ...last,
      label: entry.label,
      timestampMs: entry.timestampMs
    })
    return next
  }

  const next = [...past, entry]
  if (next.length > limit) {
    return next.slice(next.length - limit)
  }
  return next
}

export function popHistoryEntry(past: HistoryEntry[]): {
  entry: HistoryEntry | null
  remaining: HistoryEntry[]
} {
  if (past.length === 0) {
    return { entry: null, remaining: past }
  }
  return {
    entry: past[past.length - 1],
    remaining: past.slice(0, -1)
  }
}
