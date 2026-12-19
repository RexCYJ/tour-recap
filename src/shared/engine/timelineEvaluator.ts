import type { Feature, FeatureCollection } from 'geojson'
import { getAspectKey } from '../constants/resolutions'
import type { RouteSegment, ThemeId, TimelineNode, TourProject } from '../types/project'
import type { ActivePhotoState, FrameState, ViewportSize } from '../types/timeline'
import { normalizeLongitude, splitAntimeridianSegments } from '../utils/geo'
import {
  computeEffectiveDwellSec,
  computeEffectiveOverviewSec,
  computeEffectiveSegmentSec
} from '../utils/timelineDuration'
import {
  ZERO_CAMERA_PADDING,
  computeCameraAvoidancePadding,
  computePhotoCardRect,
  interpolateCameraPadding,
  resolveHudCorner
} from './canvasLayout'
import {
  GLOBE_MIN_ZOOM,
  MERCATOR_MIN_ZOOM,
  computeCameraPitch,
  computeDwellEndZoom,
  computeNodeStopZoom,
  computeOverviewCameraTarget,
  computeTravelZoomProfile,
  evaluateDwellZoom,
  evaluateTravelZoom
} from './smartCamera'
import {
  clamp,
  computeForwardBearing,
  computeGreatCircleDistanceKm,
  deterministicHash01,
  easeInOutCubic,
  easeOutCubic,
  slerpPathToProgress,
  slerpPoint
} from './sphericalMath'

const DEFAULT_EMPTY_CAMERA = {
  center: [121.5654, 25.033] as [number, number],
  zoom: 2.4,
  pitch: 0,
  bearing: 0,
  padding: ZERO_CAMERA_PADDING
}

const EMPTY_FEATURE_COLLECTION: FeatureCollection = {
  type: 'FeatureCollection',
  features: []
}

export interface DwellSpan {
  kind: 'DWELL'
  nodeIndex: number
  node: TimelineNode
  stopZoom: number
  startSec: number
  endSec: number
  durationSec: number
}

export interface TravelSpan {
  kind: 'TRAVEL'
  segmentIndex: number
  fromNodeIndex: number
  toNodeIndex: number
  fromNode: TimelineNode
  toNode: TimelineNode
  segment: RouteSegment
  fromStopZoom: number
  toStopZoom: number
  startSec: number
  endSec: number
  durationSec: number
}

export interface OverviewSpan {
  kind: 'OVERVIEW'
  lastNodeIndex: number
  lastNode: TimelineNode
  startZoom: number
  startSec: number
  endSec: number
  durationSec: number
}

export type TimelineSpan = DwellSpan | TravelSpan | OverviewSpan

export interface TimelineSchedule {
  spans: TimelineSpan[]
  totalDurationSec: number
}

function buildFallbackSegment(fromNode: TimelineNode, toNode: TimelineNode): RouteSegment {
  return {
    id: `fallback-${fromNode.id}-${toNode.id}`,
    fromNodeId: fromNode.id,
    toNodeId: toNode.id,
    transportMode: 'none',
    durationSec: 2.2,
    speedMultiplier: 1.0
  }
}

/**
 * Expands the project's nodes and segments into contiguous, non-overlapping DWELL and TRAVEL spans.
 */
export function buildTimelineSchedule(project: TourProject): TimelineSchedule {
  const { nodes, segments, canvas } = project
  if (nodes.length === 0) {
    return { spans: [], totalDurationSec: 0 }
  }

  const segmentByPair = new Map<string, RouteSegment>()
  for (const seg of segments) {
    segmentByPair.set(`${seg.fromNodeId}->${seg.toNodeId}`, seg)
  }

  const spans: TimelineSpan[] = []
  let cursor = 0
  const stopZooms = nodes.map((n) => computeNodeStopZoom(n.clusterRadiusMeters))

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    const dwellDurationSec = Math.max(
      0.05,
      computeEffectiveDwellSec(node, canvas.globalSpeedMultiplier)
    )
    const dwellEnd = cursor + dwellDurationSec
    spans.push({
      kind: 'DWELL',
      nodeIndex: i,
      node,
      stopZoom: stopZooms[i],
      startSec: cursor,
      endSec: dwellEnd,
      durationSec: dwellDurationSec
    })
    cursor = dwellEnd

    if (i < nodes.length - 1) {
      const nextNode = nodes[i + 1]
      const segment =
        segmentByPair.get(`${node.id}->${nextNode.id}`) ?? buildFallbackSegment(node, nextNode)
      const travelDurationSec = Math.max(
        0.05,
        computeEffectiveSegmentSec(segment, canvas.globalSpeedMultiplier)
      )
      const travelEnd = cursor + travelDurationSec
      spans.push({
        kind: 'TRAVEL',
        segmentIndex: i,
        fromNodeIndex: i,
        toNodeIndex: i + 1,
        fromNode: node,
        toNode: nextNode,
        segment,
        fromStopZoom: stopZooms[i],
        toStopZoom: stopZooms[i + 1],
        startSec: cursor,
        endSec: travelEnd,
        durationSec: travelDurationSec
      })
      cursor = travelEnd
    }
  }

  if (nodes.length >= 2) {
    const lastIdx = nodes.length - 1
    const overviewDurationSec = Math.max(
      0.2,
      computeEffectiveOverviewSec(nodes.length, canvas.globalSpeedMultiplier)
    )
    spans.push({
      kind: 'OVERVIEW',
      lastNodeIndex: lastIdx,
      lastNode: nodes[lastIdx],
      startZoom: computeDwellEndZoom(stopZooms[lastIdx]),
      startSec: cursor,
      endSec: cursor + overviewDurationSec,
      durationSec: overviewDurationSec
    })
    cursor += overviewDurationSec
  }

  return {
    spans,
    totalDurationSec: cursor
  }
}

export function getNodeStartTimeSec(project: TourProject, nodeId: string): number | null {
  const schedule = buildTimelineSchedule(project)
  for (const span of schedule.spans) {
    if (span.kind === 'DWELL' && span.node.id === nodeId) {
      return span.startSec
    }
  }
  return null
}

function buildSegmentFeatures(
  fromNode: TimelineNode,
  toNode: TimelineNode,
  segment: RouteSegment,
  progress: number,
  status: 'completed' | 'active'
): Feature[] {
  const rawPoints = slerpPathToProgress(fromNode.coordinate, toNode.coordinate, progress)
  if (rawPoints.length < 2) return []

  const parts = splitAntimeridianSegments(rawPoints)
  const features: Feature[] = []

  for (const part of parts) {
    if (part.length < 2) continue
    features.push({
      type: 'Feature',
      properties: {
        segmentId: segment.id,
        mode: segment.transportMode,
        isAirborne: segment.transportMode === 'plane',
        progress,
        status
      },
      geometry: {
        type: 'LineString',
        coordinates: part
      }
    })
  }

  return features
}

function buildNodesFeatureCollection(
  nodes: TimelineNode[],
  activeNodeIndex: number,
  visitedThroughIndex: number
): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: nodes.map((node, index) => {
      const status =
        index === activeNodeIndex
          ? 'active'
          : index <= visitedThroughIndex
            ? 'visited'
            : 'upcoming'

      return {
        type: 'Feature',
        properties: {
          nodeId: node.id,
          index,
          orderLabel: String(index + 1),
          placeName: node.placeName,
          type: node.type,
          status
        },
        geometry: {
          type: 'Point',
          coordinates: [normalizeLongitude(node.coordinate.lng), node.coordinate.lat]
        }
      }
    })
  }
}

function computePhotoRotationDeg(nodeId: string, theme: ThemeId): number {
  if (theme !== 'diary') return 0
  const tilt = deterministicHash01(`${nodeId}:tilt`) * 7 - 3.5
  return Math.round(tilt * 100) / 100
}

function easeOutBack(t: number): number {
  const c1 = 1.70158
  const c3 = c1 + 1
  const x = clamp(t, 0, 1) - 1
  return 1 + c3 * x * x * x + c1 * x * x
}

interface ThemeCardTransitionTiming {
  fadeInSec: number
  fadeOutSec: number
}

function getThemeCardTiming(theme: ThemeId): ThemeCardTransitionTiming {
  switch (theme) {
    case 'original':
      return { fadeInSec: 0.24, fadeOutSec: 0.2 }
    case 'tech':
      return { fadeInSec: 0.18, fadeOutSec: 0.18 }
    case 'diary':
      return { fadeInSec: 0.28, fadeOutSec: 0.2 }
    case 'retro':
      return { fadeInSec: 0.28, fadeOutSec: 0.24 }
    case 'rococo':
      return { fadeInSec: 0.36, fadeOutSec: 0.28 }
  }
}

function nodeHasVisiblePhotos(project: TourProject, node: TimelineNode): boolean {
  return node.photoIds.some((id) => {
    const p = project.photos[id]
    return Boolean(p) && !p.hidden
  })
}

function evaluateDwellPhotos(
  project: TourProject,
  node: TimelineNode,
  localTimeSec: number,
  dwellDurationSec: number,
  isFinalNode: boolean,
  hasOverview: boolean
): ActivePhotoState[] {
  const visiblePhotoIds = node.photoIds.filter((id) => {
    const p = project.photos[id]
    return Boolean(p) && !p.hidden
  })

  const total = visiblePhotoIds.length
  if (total === 0) return []

  const slotDur = dwellDurationSec / total
  const activeIndex =
    localTimeSec <= 0
      ? 0
      : Math.min(total - 1, Math.floor(localTimeSec / Math.max(1e-6, slotDur)))

  const photoId = visiblePhotoIds[activeIndex]
  const slotStart = activeIndex * slotDur
  const slotEnd = (activeIndex + 1) * slotDur
  const isFirstInCluster = activeIndex === 0
  const isLastInCluster = activeIndex === total - 1
  const isLastOfLastNode = isFinalNode && isLastInCluster && !hasOverview

  const theme = project.canvas.theme
  const timing = getThemeCardTiming(theme)

  // Cluster photo switches are crisp hard cuts (no crossfade / fade-in / fade-out between photos).
  // Only the first arrival and final departure before traveling use a deterministic theme transition.
  const fadeInSec = isFirstInCluster ? Math.min(timing.fadeInSec, slotDur * 0.25) : 0
  const fadeOutSec =
    isLastInCluster && !isLastOfLastNode ? Math.min(timing.fadeOutSec, slotDur * 0.22) : 0

  const enterT = fadeInSec > 1e-4 ? clamp((localTimeSec - slotStart) / fadeInSec, 0, 1) : 1
  const exitT = fadeOutSec > 1e-4 ? clamp((slotEnd - localTimeSec) / fadeOutSec, 0, 1) : 1

  const opacity = clamp(Math.min(enterT, exitT), 0, 1)
  if (opacity <= 0.001) return []

  const enterEased = easeOutCubic(enterT)
  const exitEased = easeOutCubic(exitT)

  let scale = 1
  let offsetY = 0

  if (exitT < 1) {
    switch (theme) {
      case 'original':
        scale = 0.97 + 0.03 * exitEased
        offsetY = -8 * (1 - exitEased)
        break
      case 'tech':
        scale = 0.94 + 0.06 * exitEased
        offsetY = 0
        break
      case 'diary':
        scale = 0.96 + 0.04 * exitEased
        offsetY = -8 * (1 - exitEased)
        break
      case 'retro':
        scale = 0.99 + 0.01 * exitEased
        offsetY = 0
        break
      case 'rococo':
        scale = 0.97 + 0.03 * exitEased
        offsetY = -12 * (1 - exitEased)
        break
    }
  } else if (enterT < 1) {
    switch (theme) {
      case 'original':
        scale = 0.96 + 0.04 * enterEased
        offsetY = 12 * (1 - enterEased)
        break
      case 'tech':
        scale = 0.9 + 0.1 * enterEased
        offsetY = 0
        break
      case 'diary': {
        const bounce = easeOutBack(enterT)
        scale = 0.86 + 0.14 * bounce
        offsetY = -14 * (1 - enterEased)
        break
      }
      case 'retro':
        scale = 0.985 + 0.015 * enterEased
        offsetY = 0
        break
      case 'rococo':
        scale = 0.96 + 0.04 * enterEased
        offsetY = 22 * (1 - enterEased)
        break
    }
  }

  return [
    {
      photoId,
      nodeId: node.id,
      orderIndex: activeIndex,
      totalInNode: total,
      opacity,
      scale,
      offsetY,
      rotationDeg: computePhotoRotationDeg(node.id, theme)
    }
  ]
}

function formatDateShort(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`
}

function dedupeConsecutive(items: string[]): string[] {
  const out: string[] = []
  for (const raw of items) {
    const item = raw.trim()
    if (!item) continue
    if (out.length === 0 || out[out.length - 1] !== item) {
      out.push(item)
    }
  }
  return out
}

function extractNodeRegionLabel(node: TimelineNode): string {
  const city = node.city?.trim()
  if (city) return city
  if (node.placeName.includes('·')) {
    const firstPart = node.placeName.split('·')[0]?.trim()
    if (firstPart) return firstPart
  }
  const country = node.country?.trim()
  if (country) return country
  return node.placeName.trim()
}

function computeMaxPairDistanceKm(nodes: TimelineNode[]): number {
  if (nodes.length < 2) return 0
  let maxKm = 0

  if (nodes.length <= 60) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const d = computeGreatCircleDistanceKm(nodes[i].coordinate, nodes[j].coordinate)
        if (d > maxKm) maxKm = d
      }
    }
    return maxKm
  }

  // Deterministic sampled check for large itineraries
  const stride = Math.max(1, Math.floor(nodes.length / 30))
  const sampled: TimelineNode[] = []
  for (let i = 0; i < nodes.length; i += stride) sampled.push(nodes[i])
  if (sampled[sampled.length - 1] !== nodes[nodes.length - 1]) {
    sampled.push(nodes[nodes.length - 1])
  }
  for (let i = 0; i < sampled.length; i++) {
    for (let j = i + 1; j < sampled.length; j++) {
      const d = computeGreatCircleDistanceKm(sampled[i].coordinate, sampled[j].coordinate)
      if (d > maxKm) maxKm = d
    }
  }
  return maxKm
}

/**
 * Decides the overview HUD title from the displayed nodes' movement range:
 * - Same-city / local trips keep specific landmark names
 * - Cross-city / regional trips show only city or region names
 * - Long-haul multi-country trips with many stops summarize by country
 */
export function buildOverviewTitle(nodes: TimelineNode[]): string {
  if (nodes.length === 0) return ''
  const first = nodes[0]
  const last = nodes[nodes.length - 1]
  if (nodes.length === 1) return first.placeName

  const maxDistKm = computeMaxPairDistanceKm(nodes)
  const explicitCities = new Set<string>()
  for (const node of nodes) {
    const city = node.city?.trim()
    if (city) explicitCities.add(city)
  }

  const isSameCityLocal =
    (explicitCities.size > 0 && explicitCities.size <= 1 && maxDistKm <= 40) ||
    (explicitCities.size === 0 && maxDistKm <= 25)

  if (isSameCityLocal) {
    return first.placeName !== last.placeName
      ? `${first.placeName} → ${last.placeName}`
      : `${first.placeName} 環線行程`
  }

  const regionChain = dedupeConsecutive(nodes.map(extractNodeRegionLabel))
  const countryChain = dedupeConsecutive(
    nodes.map((n) => n.country?.trim() ?? '').filter(Boolean)
  )

  if (regionChain.length === 0) {
    return first.placeName !== last.placeName
      ? `${first.placeName} → ${last.placeName}`
      : `${first.placeName} 環線行程`
  }

  if (regionChain.length === 1) {
    return regionChain[0]
  }

  if (regionChain.length === 2 || regionChain.length === 3) {
    if (regionChain.length === 3 && regionChain[0] === regionChain[2]) {
      return `${regionChain[0]} ⇄ ${regionChain[1]}`
    }
    return regionChain.join(' → ')
  }

  // regionChain.length >= 4
  if (countryChain.length >= 2 && countryChain.length <= 3 && maxDistKm > 2500) {
    return countryChain.join(' → ')
  }

  const firstRegion = regionChain[0]
  const lastRegion = regionChain[regionChain.length - 1]
  if (firstRegion !== lastRegion) {
    return `${firstRegion} → ${lastRegion}`
  }

  const uniqueRegions = Array.from(new Set(regionChain))
  if (uniqueRegions.length === 2) {
    return `${uniqueRegions[0]} ⇄ ${uniqueRegions[1]}`
  }
  if (countryChain.length === 1) {
    return `${countryChain[0]}環線`
  }
  return `${firstRegion} 環線`
}

function interpolateIsoTimestamp(fromIso: string, toIso: string, s: number): string {
  const t1 = Date.parse(fromIso)
  const t2 = Date.parse(toIso)
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) {
    return s < 0.5 ? fromIso : toIso
  }
  return new Date(t1 + (t2 - t1) * clamp(s, 0, 1)).toISOString()
}

/**
 * Pure deterministic state-machine evaluator shared by live preview, scrubbing, and 4K export.
 */
export function evaluateTimelineState(
  project: TourProject,
  timeSec: number,
  viewport: ViewportSize
): FrameState {
  if (project.nodes.length === 0) {
    return {
      timeSec: 0,
      totalDurationSec: 0,
      phase: 'EMPTY',
      activeNodeId: null,
      activeSegmentId: null,
      segmentProgress: 0,
      camera: { ...DEFAULT_EMPTY_CAMERA },
      completedRouteGeoJson: EMPTY_FEATURE_COLLECTION,
      activeRouteGeoJson: EMPTY_FEATURE_COLLECTION,
      nodesGeoJson: EMPTY_FEATURE_COLLECTION,
      vehicle: null,
      activePhotos: [],
      hud: {
        timestamp: '',
        placeName: '',
        coordinate: null,
        corner: 'top-left',
        visible: false,
        opacity: 0
      }
    }
  }

  const aspectKey = getAspectKey(project.canvas.aspectRatio, project.canvas.orientation)
  const photoLayout = computePhotoCardRect(
    viewport,
    aspectKey,
    project.canvas.photoCardSize,
    project.canvas.photoCardPosition,
    4 / 3,
    project.canvas.fontSize
  )
  const hudCorner = resolveHudCorner(viewport, photoLayout.rect, project.canvas.fontSize)
  const showHud = project.canvas.showHud
  const dwellAvoidancePadding = computeCameraAvoidancePadding(
    viewport,
    photoLayout.rect,
    hudCorner,
    showHud,
    project.canvas.fontSize
  )

  const schedule = buildTimelineSchedule(project)
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0
  const clampedTime = clamp(safeTime, 0, schedule.totalDurationSec)

  let activeSpan = schedule.spans[schedule.spans.length - 1]
  for (const span of schedule.spans) {
    if (clampedTime < span.endSec) {
      activeSpan = span
      break
    }
  }

  const travelSpans = schedule.spans.filter((s): s is TravelSpan => s.kind === 'TRAVEL')

  if (activeSpan.kind === 'DWELL') {
    const localSec = clamp(clampedTime - activeSpan.startSec, 0, activeSpan.durationSec)
    const u = activeSpan.durationSec > 0 ? clamp(localSec / activeSpan.durationSec, 0, 1) : 1
    const zoom = evaluateDwellZoom(activeSpan.stopZoom, u)
    const pitch = computeCameraPitch(zoom)
    const node = activeSpan.node

    const completedFeatures: Feature[] = []
    for (let i = 0; i < activeSpan.nodeIndex && i < travelSpans.length; i++) {
      const ts = travelSpans[i]
      completedFeatures.push(
        ...buildSegmentFeatures(ts.fromNode, ts.toNode, ts.segment, 1, 'completed')
      )
    }

    const isFinalNode = activeSpan.nodeIndex === project.nodes.length - 1
    const hasOverview = project.nodes.length >= 2
    const activePhotos = evaluateDwellPhotos(
      project,
      node,
      localSec,
      activeSpan.durationSec,
      isFinalNode,
      hasOverview
    )
    const padding = nodeHasVisiblePhotos(project, node) ? dwellAvoidancePadding : ZERO_CAMERA_PADDING

    return {
      timeSec: clampedTime,
      totalDurationSec: schedule.totalDurationSec,
      phase: 'DWELL',
      activeNodeId: node.id,
      activeSegmentId: null,
      segmentProgress: u,
      camera: {
        center: [normalizeLongitude(node.coordinate.lng), node.coordinate.lat],
        zoom,
        pitch,
        bearing: 0,
        padding
      },
      completedRouteGeoJson: {
        type: 'FeatureCollection',
        features: completedFeatures
      },
      activeRouteGeoJson: EMPTY_FEATURE_COLLECTION,
      nodesGeoJson: buildNodesFeatureCollection(
        project.nodes,
        activeSpan.nodeIndex,
        activeSpan.nodeIndex
      ),
      vehicle: null,
      activePhotos,
      hud: {
        timestamp: node.timestamp,
        placeName: node.placeName,
        country: node.country,
        coordinate: {
          lat: node.coordinate.lat,
          lng: normalizeLongitude(node.coordinate.lng)
        },
        corner: hudCorner,
        visible: showHud,
        opacity: showHud ? 1 : 0
      }
    }
  }

  if (activeSpan.kind === 'OVERVIEW') {
    const localSec = clamp(clampedTime - activeSpan.startSec, 0, activeSpan.durationSec)
    const u = activeSpan.durationSec > 0 ? clamp(localSec / activeSpan.durationSec, 0, 1) : 1
    const PULL_FRAC = 0.72
    const pullP = u < PULL_FRAC ? easeInOutCubic(u / PULL_FRAC) : 1
    const holdT = u >= PULL_FRAC ? clamp((u - PULL_FRAC) / (1 - PULL_FRAC), 0, 1) : 0

    const overview = computeOverviewCameraTarget({
      nodes: project.nodes,
      photos: project.photos,
      viewport,
      projection: project.canvas.projection,
      maxZoomCap: Math.min(13.5, activeSpan.startZoom - 0.6)
    })

    const pos = slerpPoint(
      activeSpan.lastNode.coordinate,
      { lat: overview.center[1], lng: overview.center[0] },
      pullP
    )
    const zMin = project.canvas.projection === 'globe' ? GLOBE_MIN_ZOOM : MERCATOR_MIN_ZOOM
    const holdZoom = Math.max(zMin, overview.zoom - 0.06 * holdT)
    const zoom =
      u < PULL_FRAC ? (1 - pullP) * activeSpan.startZoom + pullP * overview.zoom : holdZoom
    const pitch = computeCameraPitch(zoom)

    const lastNodePad = nodeHasVisiblePhotos(project, activeSpan.lastNode)
      ? dwellAvoidancePadding
      : ZERO_CAMERA_PADDING
    const padding = interpolateCameraPadding(lastNodePad, ZERO_CAMERA_PADDING, pullP)

    const completedFeatures: Feature[] = []
    for (const ts of travelSpans) {
      completedFeatures.push(
        ...buildSegmentFeatures(ts.fromNode, ts.toNode, ts.segment, 1, 'completed')
      )
    }

    const firstNode = project.nodes[0]
    const lastNode = activeSpan.lastNode
    const overviewTitle = buildOverviewTitle(project.nodes)
    const firstDate = formatDateShort(firstNode.timestamp)
    const lastDate = formatDateShort(lastNode.timestamp)
    const dateRange = firstDate === lastDate ? firstDate : `${firstDate} – ${lastDate}`
    const subtitleParts = overview.usedDenseFocus
      ? [
          dateRange,
          `${project.nodes.length} 點`,
          `重點 ${overview.focusedNodeCount}/${overview.totalNodeCount}`
        ]
      : [dateRange, `${project.nodes.length} 個地點`]

    return {
      timeSec: clampedTime,
      totalDurationSec: schedule.totalDurationSec,
      phase: 'OVERVIEW',
      activeNodeId: null,
      activeSegmentId: null,
      segmentProgress: u,
      camera: {
        center: [pos.lng, pos.lat],
        zoom,
        pitch,
        bearing: 0,
        padding
      },
      completedRouteGeoJson: {
        type: 'FeatureCollection',
        features: completedFeatures
      },
      activeRouteGeoJson: EMPTY_FEATURE_COLLECTION,
      nodesGeoJson: buildNodesFeatureCollection(project.nodes, -1, project.nodes.length - 1),
      vehicle: null,
      activePhotos: [],
      hud: {
        timestamp: lastNode.timestamp,
        placeName: overviewTitle,
        subtitle: subtitleParts.join(' · '),
        country: lastNode.country,
        coordinate: { lat: overview.center[1], lng: overview.center[0] },
        corner: 'top-left',
        visible: showHud,
        opacity: showHud ? 1 : 0
      }
    }
  }

  // TRAVEL phase
  const localSec = clamp(clampedTime - activeSpan.startSec, 0, activeSpan.durationSec)
  const u = activeSpan.durationSec > 0 ? clamp(localSec / activeSpan.durationSec, 0, 1) : 1
  const s = easeInOutCubic(u)

  const { fromNode, toNode, segment } = activeSpan
  const pos = slerpPoint(fromNode.coordinate, toNode.coordinate, s)
  const zoomProfile = computeTravelZoomProfile({
    from: fromNode.coordinate,
    to: toNode.coordinate,
    zStart: computeDwellEndZoom(activeSpan.fromStopZoom),
    zEnd: activeSpan.toStopZoom,
    viewport,
    projection: project.canvas.projection
  })
  const zoom = evaluateTravelZoom(zoomProfile, u)
  const pitch = computeCameraPitch(zoom)

  const completedFeatures: Feature[] = []
  for (let i = 0; i < activeSpan.segmentIndex && i < travelSpans.length; i++) {
    const ts = travelSpans[i]
    completedFeatures.push(
      ...buildSegmentFeatures(ts.fromNode, ts.toNode, ts.segment, 1, 'completed')
    )
  }

  const activeFeatures = buildSegmentFeatures(fromNode, toNode, segment, s, 'active')
  const bearing = computeForwardBearing(fromNode.coordinate, toNode.coordinate, s)

  const vehicle =
    segment.transportMode === 'none'
      ? null
      : {
          lng: pos.lng,
          lat: pos.lat,
          bearing,
          mode: segment.transportMode,
          arcAltitudeRatio: segment.transportMode === 'plane' ? Math.sin(Math.PI * s) : 0
        }

  const fromPad = nodeHasVisiblePhotos(project, fromNode)
    ? dwellAvoidancePadding
    : ZERO_CAMERA_PADDING
  const toPad = nodeHasVisiblePhotos(project, toNode)
    ? dwellAvoidancePadding
    : ZERO_CAMERA_PADDING
  const wFrom = u <= 0.5 ? 1 - easeInOutCubic(u * 2) : 0
  const wTo = u >= 0.5 ? easeInOutCubic((u - 0.5) * 2) : 0
  const travelPadding = {
    top: Math.round(fromPad.top * wFrom + toPad.top * wTo),
    right: Math.round(fromPad.right * wFrom + toPad.right * wTo),
    bottom: Math.round(fromPad.bottom * wFrom + toPad.bottom * wTo),
    left: Math.round(fromPad.left * wFrom + toPad.left * wTo)
  }

  return {
    timeSec: clampedTime,
    totalDurationSec: schedule.totalDurationSec,
    phase: 'TRAVEL',
    activeNodeId: null,
    activeSegmentId: segment.id,
    segmentProgress: s,
    camera: {
      center: [pos.lng, pos.lat],
      zoom,
      pitch,
      bearing: 0,
      padding: travelPadding
    },
    completedRouteGeoJson: {
      type: 'FeatureCollection',
      features: completedFeatures
    },
    activeRouteGeoJson: {
      type: 'FeatureCollection',
      features: activeFeatures
    },
    nodesGeoJson: buildNodesFeatureCollection(
      project.nodes,
      -1,
      activeSpan.fromNodeIndex
    ),
    vehicle,
    activePhotos: [],
    hud: {
      timestamp: interpolateIsoTimestamp(fromNode.timestamp, toNode.timestamp, s),
      placeName: `${fromNode.placeName} → ${toNode.placeName}`,
      country: s < 0.5 ? fromNode.country : toNode.country,
      coordinate: pos,
      corner: hudCorner,
      visible: showHud,
      opacity: showHud ? 1 : 0
    }
  }
}
