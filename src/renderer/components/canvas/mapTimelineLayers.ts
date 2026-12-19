import type maplibregl from 'maplibre-gl'
import { slerpGreatCircle, splitAntimeridianSegments } from '@shared/utils/geo'
import type { RouteSegment, ThemeId, TimelineNode } from '@shared/types/project'
import type { FrameState } from '@shared/types/timeline'
import {
  ACTIVE_GROUND_GLOW_ID,
  ACTIVE_GROUND_LINE_ID,
  ACTIVE_PLANE_GLOW_ID,
  ACTIVE_PLANE_LINE_ID,
  ACTIVE_ROUTE_SOURCE_ID,
  COMPLETED_GROUND_GLOW_ID,
  COMPLETED_GROUND_LINE_ID,
  COMPLETED_PLANE_GLOW_ID,
  COMPLETED_PLANE_LINE_ID,
  COMPLETED_ROUTE_SOURCE_ID,
  NODES_ACTIVE_INNER_LAYER_ID,
  NODES_ACTIVE_LAYER_ID,
  NODES_ROCOCO_SYMBOL_LAYER_ID,
  NODES_SOURCE_ID,
  NODES_VISITED_INNER_LAYER_ID,
  NODES_VISITED_LAYER_ID,
  ROCOCO_DIAMOND_ACTIVE_IMAGE_ID,
  ROCOCO_DIAMOND_VISITED_IMAGE_ID,
  applyRouteAndNodeTheme,
  registerRococoNodeImages
} from '@themes/applyMapTheme'

export const EMPTY_FC: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: []
}

export function buildFullRouteGeoJson(
  nodes: TimelineNode[],
  segments: RouteSegment[]
): GeoJSON.FeatureCollection {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]))
  const features: GeoJSON.Feature[] = []

  for (const seg of segments) {
    const fromNode = nodeMap.get(seg.fromNodeId)
    const toNode = nodeMap.get(seg.toNodeId)
    if (!fromNode || !toNode) continue

    const rawPoints = slerpGreatCircle(fromNode.coordinate, toNode.coordinate, 48)
    const parts = splitAntimeridianSegments(rawPoints)
    for (const part of parts) {
      if (part.length < 2) continue
      features.push({
        type: 'Feature',
        properties: {
          segmentId: seg.id,
          mode: seg.transportMode,
          isAirborne: seg.transportMode === 'plane'
        },
        geometry: {
          type: 'LineString',
          coordinates: part
        }
      })
    }
  }

  return {
    type: 'FeatureCollection',
    features
  }
}

export function ensureTimelineLayers(
  map: maplibregl.Map,
  themeId: ThemeId,
  visualScale = 1
): void {
  registerRococoNodeImages(map)
  if (map.getSource(COMPLETED_ROUTE_SOURCE_ID)) {
    return
  }

  try {
    map.addSource(COMPLETED_ROUTE_SOURCE_ID, { type: 'geojson', data: EMPTY_FC })
    map.addSource(ACTIVE_ROUTE_SOURCE_ID, { type: 'geojson', data: EMPTY_FC })
    map.addSource(NODES_SOURCE_ID, { type: 'geojson', data: EMPTY_FC })

    // Completed routes
    map.addLayer({
      id: COMPLETED_GROUND_GLOW_ID,
      type: 'line',
      source: COMPLETED_ROUTE_SOURCE_ID,
      filter: ['!=', ['get', 'mode'], 'plane'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#00F0FF', 'line-width': 7, 'line-blur': 5, 'line-opacity': 0.35 }
    })
    map.addLayer({
      id: COMPLETED_GROUND_LINE_ID,
      type: 'line',
      source: COMPLETED_ROUTE_SOURCE_ID,
      filter: ['!=', ['get', 'mode'], 'plane'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#BAE6FD', 'line-width': 2.5, 'line-opacity': 0.85 }
    })
    map.addLayer({
      id: COMPLETED_PLANE_GLOW_ID,
      type: 'line',
      source: COMPLETED_ROUTE_SOURCE_ID,
      filter: ['==', ['get', 'mode'], 'plane'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#3B82F6', 'line-width': 7, 'line-blur': 5, 'line-opacity': 0.35 }
    })
    map.addLayer({
      id: COMPLETED_PLANE_LINE_ID,
      type: 'line',
      source: COMPLETED_ROUTE_SOURCE_ID,
      filter: ['==', ['get', 'mode'], 'plane'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#93C5FD',
        'line-width': 2.2,
        'line-dasharray': [3, 2],
        'line-opacity': 0.85
      }
    })

    // Active (currently traveling) route
    map.addLayer({
      id: ACTIVE_GROUND_GLOW_ID,
      type: 'line',
      source: ACTIVE_ROUTE_SOURCE_ID,
      filter: ['!=', ['get', 'mode'], 'plane'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#00F0FF', 'line-width': 9, 'line-blur': 6, 'line-opacity': 0.55 }
    })
    map.addLayer({
      id: ACTIVE_GROUND_LINE_ID,
      type: 'line',
      source: ACTIVE_ROUTE_SOURCE_ID,
      filter: ['!=', ['get', 'mode'], 'plane'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#E0FFFF', 'line-width': 3, 'line-opacity': 0.98 }
    })
    map.addLayer({
      id: ACTIVE_PLANE_GLOW_ID,
      type: 'line',
      source: ACTIVE_ROUTE_SOURCE_ID,
      filter: ['==', ['get', 'mode'], 'plane'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#3B82F6', 'line-width': 9, 'line-blur': 6, 'line-opacity': 0.55 }
    })
    map.addLayer({
      id: ACTIVE_PLANE_LINE_ID,
      type: 'line',
      source: ACTIVE_ROUTE_SOURCE_ID,
      filter: ['==', ['get', 'mode'], 'plane'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#DBEAFE',
        'line-width': 2.8,
        'line-dasharray': [3, 2],
        'line-opacity': 0.98
      }
    })

    // Timeline playback node markers
    map.addLayer({
      id: NODES_VISITED_LAYER_ID,
      type: 'circle',
      source: NODES_SOURCE_ID,
      filter: ['==', ['get', 'status'], 'visited'],
      paint: {
        'circle-radius': 5.5,
        'circle-color': '#0EA5E9',
        'circle-stroke-color': '#E0F2FE',
        'circle-stroke-width': 1.5
      }
    })
    map.addLayer({
      id: NODES_VISITED_INNER_LAYER_ID,
      type: 'circle',
      source: NODES_SOURCE_ID,
      filter: ['==', ['get', 'status'], 'visited'],
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': 2.4,
        'circle-color': '#8C2F2B'
      }
    })
    map.addLayer({
      id: NODES_ACTIVE_LAYER_ID,
      type: 'circle',
      source: NODES_SOURCE_ID,
      filter: ['==', ['get', 'status'], 'active'],
      paint: {
        'circle-radius': 8,
        'circle-color': '#00F0FF',
        'circle-stroke-color': '#FFFFFF',
        'circle-stroke-width': 2.5
      }
    })
    map.addLayer({
      id: NODES_ACTIVE_INNER_LAYER_ID,
      type: 'circle',
      source: NODES_SOURCE_ID,
      filter: ['==', ['get', 'status'], 'active'],
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': 3.4,
        'circle-color': '#8C2F2B'
      }
    })
    map.addLayer({
      id: NODES_ROCOCO_SYMBOL_LAYER_ID,
      type: 'symbol',
      source: NODES_SOURCE_ID,
      filter: ['in', ['get', 'status'], ['literal', ['visited', 'active']]],
      layout: {
        visibility: 'none',
        'icon-image': [
          'case',
          ['==', ['get', 'status'], 'active'],
          ROCOCO_DIAMOND_ACTIVE_IMAGE_ID,
          ROCOCO_DIAMOND_VISITED_IMAGE_ID
        ],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'icon-size': [
          'case',
          ['==', ['get', 'status'], 'active'],
          1.15 * visualScale,
          0.95 * visualScale
        ]
      }
    })

    applyRouteAndNodeTheme(map, themeId, visualScale)
  } catch {
    // Style may still be transitioning
  }
}

export function syncRouteAndNodeLayers(
  map: maplibregl.Map,
  frameState: FrameState | null,
  nodes: TimelineNode[],
  segments: RouteSegment[],
  themeId: ThemeId,
  visualScale = 1
): void {
  ensureTimelineLayers(map, themeId, visualScale)

  const completedSrc = map.getSource(COMPLETED_ROUTE_SOURCE_ID) as
    | maplibregl.GeoJSONSource
    | undefined
  const activeSrc = map.getSource(ACTIVE_ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined
  const nodesSrc = map.getSource(NODES_SOURCE_ID) as maplibregl.GeoJSONSource | undefined

  if (frameState) {
    completedSrc?.setData(frameState.completedRouteGeoJson)
    activeSrc?.setData(frameState.activeRouteGeoJson)
    nodesSrc?.setData(frameState.nodesGeoJson)
  } else {
    completedSrc?.setData(buildFullRouteGeoJson(nodes, segments))
    activeSrc?.setData(EMPTY_FC)
    nodesSrc?.setData(EMPTY_FC)
  }
}
