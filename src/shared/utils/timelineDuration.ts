import {
  DEFAULT_BASE_DWELL_SEC,
  DEFAULT_EXTRA_PHOTO_DWELL_SEC
} from '../constants/defaults'
import type { RouteSegment, TimelineNode } from '../types/project'

export function computeDefaultDwellSec(visiblePhotoCount: number): number {
  if (visiblePhotoCount <= 1) {
    return DEFAULT_BASE_DWELL_SEC
  }
  return Number(
    (DEFAULT_BASE_DWELL_SEC + (visiblePhotoCount - 1) * DEFAULT_EXTRA_PHOTO_DWELL_SEC).toFixed(1)
  )
}

export function computeEffectiveDwellSec(
  node: TimelineNode,
  globalSpeedMultiplier: number
): number {
  return node.dwellDurationSec / Math.max(0.1, globalSpeedMultiplier)
}

export function computeEffectiveSegmentSec(
  segment: RouteSegment,
  globalSpeedMultiplier: number
): number {
  return segment.durationSec / Math.max(0.05, segment.speedMultiplier * globalSpeedMultiplier)
}

export const DEFAULT_OVERVIEW_DURATION_SEC = 4.2

export function computeEffectiveOverviewSec(
  nodeCount: number,
  globalSpeedMultiplier: number
): number {
  if (nodeCount < 2) return 0
  return DEFAULT_OVERVIEW_DURATION_SEC / Math.max(0.1, globalSpeedMultiplier)
}

export function computeTotalDurationSec(
  nodes: TimelineNode[],
  segments: RouteSegment[],
  globalSpeedMultiplier: number
): number {
  if (nodes.length === 0) return 0

  let total = 0
  for (const node of nodes) {
    total += computeEffectiveDwellSec(node, globalSpeedMultiplier)
  }

  const segmentByPair = new Map<string, RouteSegment>()
  for (const seg of segments) {
    segmentByPair.set(`${seg.fromNodeId}->${seg.toNodeId}`, seg)
  }

  for (let i = 0; i < nodes.length - 1; i++) {
    const seg = segmentByPair.get(`${nodes[i].id}->${nodes[i + 1].id}`)
    if (seg) {
      total += computeEffectiveSegmentSec(seg, globalSpeedMultiplier)
    }
  }

  total += computeEffectiveOverviewSec(nodes.length, globalSpeedMultiplier)
  return total
}
