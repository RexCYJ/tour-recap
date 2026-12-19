import type maplibregl from 'maplibre-gl'
import type { ProjectionMode, ThemeId } from '@shared/types/project'
import { THEME_CONFIGS, type RouteLineStyle } from './themeConfigs'

export const TOUR_LAYER_PREFIX = 'tour-'

export const COMPLETED_ROUTE_SOURCE_ID = 'tour-route-completed'
export const ACTIVE_ROUTE_SOURCE_ID = 'tour-route-active'
export const NODES_SOURCE_ID = 'tour-nodes'

export const COMPLETED_GROUND_GLOW_ID = 'tour-completed-ground-glow'
export const COMPLETED_GROUND_LINE_ID = 'tour-completed-ground-line'
export const COMPLETED_PLANE_GLOW_ID = 'tour-completed-plane-glow'
export const COMPLETED_PLANE_LINE_ID = 'tour-completed-plane-line'

export const ACTIVE_GROUND_GLOW_ID = 'tour-active-ground-glow'
export const ACTIVE_GROUND_LINE_ID = 'tour-active-ground-line'
export const ACTIVE_PLANE_GLOW_ID = 'tour-active-plane-glow'
export const ACTIVE_PLANE_LINE_ID = 'tour-active-plane-line'

export const NODES_VISITED_LAYER_ID = 'tour-nodes-visited'
export const NODES_VISITED_INNER_LAYER_ID = 'tour-nodes-visited-inner'
export const NODES_ACTIVE_LAYER_ID = 'tour-nodes-active'
export const NODES_ACTIVE_INNER_LAYER_ID = 'tour-nodes-active-inner'
export const NODES_ROCOCO_SYMBOL_LAYER_ID = 'tour-nodes-rococo-symbol'

export const ROCOCO_DIAMOND_VISITED_IMAGE_ID = 'tour-rococo-diamond-visited'
export const ROCOCO_DIAMOND_ACTIVE_IMAGE_ID = 'tour-rococo-diamond-active'

export type SemanticLayerRole =
  | 'background'
  | 'water'
  | 'waterway'
  | 'landcover'
  | 'landuse'
  | 'building'
  | 'road-casing'
  | 'road'
  | 'boundary'
  | 'water-label'
  | 'label'
  | 'ignore'

export interface StyleLayerLike {
  id: string
  type: string
  'source-layer'?: string
  layout?: Record<string, unknown>
  paint?: Record<string, unknown>
}

interface OriginalLayerProps {
  paint: Record<string, unknown>
  layout: Record<string, unknown>
}

const SNAPSHOT_PAINT_PROPS = [
  'background-color',
  'fill-color',
  'fill-outline-color',
  'fill-extrusion-color',
  'line-color',
  'text-color',
  'text-halo-color',
  'text-halo-width'
] as const

const SNAPSHOT_LAYOUT_PROPS = ['text-letter-spacing'] as const

const originalStyleSnapshots = new WeakMap<maplibregl.Map, Map<string, OriginalLayerProps>>()

export function clearOriginalStyleSnapshot(map: maplibregl.Map): void {
  originalStyleSnapshots.delete(map)
}

export function captureOriginalStyleSnapshot(map: maplibregl.Map): Map<string, OriginalLayerProps> {
  const existing = originalStyleSnapshots.get(map)
  if (existing) return existing

  const snapshot = new Map<string, OriginalLayerProps>()
  let layers: StyleLayerLike[] = []
  try {
    layers = (map.getStyle()?.layers ?? []) as StyleLayerLike[]
  } catch {
    layers = []
  }

  for (const layer of layers) {
    if ((layer.id || '').toLowerCase().startsWith(TOUR_LAYER_PREFIX)) continue

    const paint: Record<string, unknown> = {}
    for (const prop of SNAPSHOT_PAINT_PROPS) {
      paint[prop] = layer.paint && prop in layer.paint ? layer.paint[prop] : undefined
    }

    const layout: Record<string, unknown> = {}
    for (const prop of SNAPSHOT_LAYOUT_PROPS) {
      layout[prop] = layer.layout && prop in layer.layout ? layer.layout[prop] : undefined
    }

    snapshot.set(layer.id, { paint, layout })
  }

  originalStyleSnapshots.set(map, snapshot)
  return snapshot
}

export function classifyMapLayer(layer: StyleLayerLike): SemanticLayerRole {
  const id = (layer.id || '').toLowerCase()
  const srcLayer = (layer['source-layer'] || '').toLowerCase()

  if (id.startsWith(TOUR_LAYER_PREFIX)) {
    return 'ignore'
  }

  if (layer.type === 'background') {
    return 'background'
  }

  if (layer.type === 'symbol') {
    const hasText = Boolean(layer.layout && 'text-field' in layer.layout && layer.layout['text-field'])
    if (!hasText) {
      return 'ignore'
    }
    if (
      srcLayer.includes('water') ||
      id.includes('water') ||
      id.includes('ocean') ||
      id.includes('sea') ||
      id.includes('river') ||
      id.includes('lake')
    ) {
      return 'water-label'
    }
    return 'label'
  }

  if (layer.type === 'fill' || layer.type === 'fill-extrusion') {
    if (srcLayer === 'water' || id.includes('water') || id.includes('ocean') || id.includes('lake')) {
      return 'water'
    }
    if (
      srcLayer === 'building' ||
      id.includes('building')
    ) {
      return 'building'
    }
    if (
      srcLayer === 'park' ||
      srcLayer === 'landcover' ||
      id.includes('park') ||
      id.includes('forest') ||
      id.includes('wood') ||
      id.includes('grass') ||
      id.includes('green') ||
      id.includes('landcover')
    ) {
      return 'landcover'
    }
    if (
      srcLayer === 'landuse' ||
      id.includes('landuse') ||
      id.includes('residential') ||
      id.includes('industrial') ||
      id.includes('commercial') ||
      id.includes('school') ||
      id.includes('hospital') ||
      id.includes('cemetery')
    ) {
      return 'landuse'
    }
    return 'ignore'
  }

  if (layer.type === 'line') {
    if (
      srcLayer === 'boundary' ||
      id.includes('boundary') ||
      id.includes('admin') ||
      id.includes('border')
    ) {
      return 'boundary'
    }
    if (
      srcLayer === 'waterway' ||
      id.includes('waterway') ||
      id.includes('river') ||
      id.includes('stream') ||
      id.includes('canal')
    ) {
      return 'waterway'
    }
    if (
      srcLayer === 'transportation' ||
      id.includes('road') ||
      id.includes('highway') ||
      id.includes('street') ||
      id.includes('motorway') ||
      id.includes('trunk') ||
      id.includes('rail') ||
      id.includes('bridge') ||
      id.includes('tunnel') ||
      id.includes('path') ||
      id.includes('aeroway')
    ) {
      if (id.includes('casing') || id.includes('outline') || id.includes('edge')) {
        return 'road-casing'
      }
      return 'road'
    }
    return 'ignore'
  }

  return 'ignore'
}

function safeSetPaint(
  map: maplibregl.Map,
  layerId: string,
  prop: string,
  value: unknown
): void {
  try {
    if (map.getLayer(layerId)) {
      map.setPaintProperty(layerId, prop, value)
    }
  } catch {
    // Ignore properties unsupported by specific custom style layers
  }
}

function safeSetLayout(
  map: maplibregl.Map,
  layerId: string,
  prop: string,
  value: unknown
): void {
  try {
    if (map.getLayer(layerId)) {
      map.setLayoutProperty(layerId, prop, value)
    }
  } catch {
    // Ignore properties unsupported by specific custom style layers
  }
}

function applyLineStyle(
  map: maplibregl.Map,
  layerId: string,
  style: RouteLineStyle,
  visualScale = 1
): void {
  if (!map.getLayer(layerId)) return
  safeSetPaint(map, layerId, 'line-color', style.color)
  safeSetPaint(map, layerId, 'line-width', style.width * visualScale)
  safeSetPaint(map, layerId, 'line-blur', style.blur * visualScale)
  safeSetPaint(map, layerId, 'line-opacity', style.opacity)
  safeSetPaint(map, layerId, 'line-dasharray', style.dasharray ?? undefined)
  safeSetLayout(map, layerId, 'line-cap', style.cap)
  safeSetLayout(map, layerId, 'line-join', 'round')
}

export function applyRouteAndNodeTheme(
  map: maplibregl.Map,
  themeId: ThemeId,
  visualScale = 1
): void {
  const theme = THEME_CONFIGS[themeId]
  const airSeaFilter = theme.routes.separateSeaMode
    ? ['in', ['get', 'mode'], ['literal', ['plane', 'boat']]]
    : ['==', ['get', 'mode'], 'plane']
  const groundFilter = theme.routes.separateSeaMode
    ? ['!', ['in', ['get', 'mode'], ['literal', ['plane', 'boat']]]]
    : ['!=', ['get', 'mode'], 'plane']

  try {
    if (map.getLayer(COMPLETED_GROUND_GLOW_ID)) map.setFilter(COMPLETED_GROUND_GLOW_ID, groundFilter as maplibregl.FilterSpecification)
    if (map.getLayer(COMPLETED_GROUND_LINE_ID)) map.setFilter(COMPLETED_GROUND_LINE_ID, groundFilter as maplibregl.FilterSpecification)
    if (map.getLayer(COMPLETED_PLANE_GLOW_ID)) map.setFilter(COMPLETED_PLANE_GLOW_ID, airSeaFilter as maplibregl.FilterSpecification)
    if (map.getLayer(COMPLETED_PLANE_LINE_ID)) map.setFilter(COMPLETED_PLANE_LINE_ID, airSeaFilter as maplibregl.FilterSpecification)
    if (map.getLayer(ACTIVE_GROUND_GLOW_ID)) map.setFilter(ACTIVE_GROUND_GLOW_ID, groundFilter as maplibregl.FilterSpecification)
    if (map.getLayer(ACTIVE_GROUND_LINE_ID)) map.setFilter(ACTIVE_GROUND_LINE_ID, groundFilter as maplibregl.FilterSpecification)
    if (map.getLayer(ACTIVE_PLANE_GLOW_ID)) map.setFilter(ACTIVE_PLANE_GLOW_ID, airSeaFilter as maplibregl.FilterSpecification)
    if (map.getLayer(ACTIVE_PLANE_LINE_ID)) map.setFilter(ACTIVE_PLANE_LINE_ID, airSeaFilter as maplibregl.FilterSpecification)
  } catch {
    // Style may still be transitioning
  }

  applyLineStyle(map, COMPLETED_GROUND_GLOW_ID, theme.routes.completedGround.underlay, visualScale)
  applyLineStyle(map, COMPLETED_GROUND_LINE_ID, theme.routes.completedGround.core, visualScale)
  applyLineStyle(map, COMPLETED_PLANE_GLOW_ID, theme.routes.completedAirSea.underlay, visualScale)
  applyLineStyle(map, COMPLETED_PLANE_LINE_ID, theme.routes.completedAirSea.core, visualScale)

  applyLineStyle(map, ACTIVE_GROUND_GLOW_ID, theme.routes.activeGround.underlay, visualScale)
  applyLineStyle(map, ACTIVE_GROUND_LINE_ID, theme.routes.activeGround.core, visualScale)
  applyLineStyle(map, ACTIVE_PLANE_GLOW_ID, theme.routes.activeAirSea.underlay, visualScale)
  applyLineStyle(map, ACTIVE_PLANE_LINE_ID, theme.routes.activeAirSea.core, visualScale)

  const isRococo = theme.nodes.kind === 'diamond-pearl'
  const isDoubleRing = theme.nodes.kind === 'double-ring'

  safeSetLayout(map, NODES_VISITED_LAYER_ID, 'visibility', isRococo ? 'none' : 'visible')
  safeSetLayout(map, NODES_ACTIVE_LAYER_ID, 'visibility', isRococo ? 'none' : 'visible')
  safeSetLayout(map, NODES_VISITED_INNER_LAYER_ID, 'visibility', isDoubleRing ? 'visible' : 'none')
  safeSetLayout(map, NODES_ACTIVE_INNER_LAYER_ID, 'visibility', isDoubleRing ? 'visible' : 'none')
  safeSetLayout(map, NODES_ROCOCO_SYMBOL_LAYER_ID, 'visibility', isRococo ? 'visible' : 'none')

  safeSetPaint(map, NODES_VISITED_LAYER_ID, 'circle-color', theme.nodes.visitedColor)
  safeSetPaint(map, NODES_VISITED_LAYER_ID, 'circle-stroke-color', theme.nodes.visitedStroke)
  safeSetPaint(
    map,
    NODES_VISITED_LAYER_ID,
    'circle-stroke-width',
    (isDoubleRing ? 1.8 : 1.5) * visualScale
  )
  safeSetPaint(map, NODES_VISITED_LAYER_ID, 'circle-radius', theme.nodes.visitedRadius * visualScale)

  safeSetPaint(map, NODES_ACTIVE_LAYER_ID, 'circle-color', theme.nodes.activeColor)
  safeSetPaint(map, NODES_ACTIVE_LAYER_ID, 'circle-stroke-color', theme.nodes.activeStroke)
  safeSetPaint(
    map,
    NODES_ACTIVE_LAYER_ID,
    'circle-stroke-width',
    (isDoubleRing ? 2.2 : 2.5) * visualScale
  )
  safeSetPaint(map, NODES_ACTIVE_LAYER_ID, 'circle-radius', theme.nodes.activeRadius * visualScale)

  if (isDoubleRing) {
    safeSetPaint(
      map,
      NODES_VISITED_INNER_LAYER_ID,
      'circle-color',
      theme.nodes.visitedInner ?? '#8C2F2B'
    )
    safeSetPaint(map, NODES_VISITED_INNER_LAYER_ID, 'circle-radius', 2.4 * visualScale)
    safeSetPaint(
      map,
      NODES_ACTIVE_INNER_LAYER_ID,
      'circle-color',
      theme.nodes.activeInner ?? '#8C2F2B'
    )
    safeSetPaint(map, NODES_ACTIVE_INNER_LAYER_ID, 'circle-radius', 3.4 * visualScale)
  }

  if (isRococo) {
    safeSetLayout(map, NODES_ROCOCO_SYMBOL_LAYER_ID, 'icon-size', [
      'case',
      ['==', ['get', 'status'], 'active'],
      1.15 * visualScale,
      0.95 * visualScale
    ])
  }
}

export function applyMapTheme(
  map: maplibregl.Map,
  themeId: ThemeId,
  projection: ProjectionMode,
  visualScale = 1
): void {
  const theme = THEME_CONFIGS[themeId]
  const palette = theme.mapPalette
  const snapshot = captureOriginalStyleSnapshot(map)

  // Switch off remote glyph PBFs so MapLibre renders all labels locally via TinySDF
  // using our offline bundled @font-face fonts (zero CDN dependency).
  try {
    if (typeof map.getGlyphs === 'function' && map.getGlyphs() !== null) {
      map.setGlyphs(null)
    }
  } catch {
    // Ignore if style is still initializing
  }

  let layers: StyleLayerLike[] = []
  try {
    layers = (map.getStyle()?.layers ?? []) as StyleLayerLike[]
  } catch {
    layers = []
  }

  if (theme.preserveBaseMapStyle) {
    for (const layer of layers) {
      const role = classifyMapLayer(layer)
      if (role === 'ignore') continue

      const orig = snapshot.get(layer.id)
      if (orig) {
        for (const prop of SNAPSHOT_PAINT_PROPS) {
          if (orig.paint[prop] !== undefined) {
            safeSetPaint(map, layer.id, prop, orig.paint[prop])
          } else {
            safeSetPaint(map, layer.id, prop, undefined)
          }
        }
        for (const prop of SNAPSHOT_LAYOUT_PROPS) {
          safeSetLayout(map, layer.id, prop, orig.layout[prop])
        }
      }

      if (role === 'label' || role === 'water-label') {
        safeSetLayout(map, layer.id, 'text-font', theme.fonts.mapTextFont)
      }
    }
  } else {
    for (const layer of layers) {
      const role = classifyMapLayer(layer)
      switch (role) {
        case 'background':
          // OpenFreeMap renders base land area using the background layer
          safeSetPaint(map, layer.id, 'background-color', palette.land)
          break
        case 'water':
          safeSetPaint(map, layer.id, 'fill-color', palette.water)
          safeSetPaint(map, layer.id, 'fill-outline-color', palette.water)
          break
        case 'waterway':
          safeSetPaint(map, layer.id, 'line-color', palette.water)
          break
        case 'landcover':
          safeSetPaint(map, layer.id, 'fill-color', palette.landcover)
          break
        case 'landuse':
          safeSetPaint(map, layer.id, 'fill-color', palette.landSubtle)
          break
        case 'building':
          if (layer.type === 'fill-extrusion') {
            safeSetPaint(map, layer.id, 'fill-extrusion-color', palette.building)
          } else {
            safeSetPaint(map, layer.id, 'fill-color', palette.building)
            safeSetPaint(map, layer.id, 'fill-outline-color', palette.buildingOutline)
          }
          break
        case 'road-casing':
          safeSetPaint(map, layer.id, 'line-color', palette.roadCasing)
          break
        case 'road':
          safeSetPaint(map, layer.id, 'line-color', palette.road)
          break
        case 'boundary':
          safeSetPaint(map, layer.id, 'line-color', palette.boundary)
          break
        case 'water-label':
          safeSetPaint(map, layer.id, 'text-color', palette.waterLabel)
          safeSetPaint(map, layer.id, 'text-halo-color', palette.water)
          safeSetPaint(map, layer.id, 'text-halo-width', 1.2)
          safeSetLayout(map, layer.id, 'text-font', theme.fonts.mapTextFont)
          safeSetLayout(map, layer.id, 'text-letter-spacing', theme.fonts.labelLetterSpacing)
          break
        case 'label':
          safeSetPaint(map, layer.id, 'text-color', palette.label)
          safeSetPaint(map, layer.id, 'text-halo-color', palette.labelHalo)
          safeSetPaint(map, layer.id, 'text-halo-width', 1.4)
          safeSetLayout(map, layer.id, 'text-font', theme.fonts.mapTextFont)
          safeSetLayout(map, layer.id, 'text-letter-spacing', theme.fonts.labelLetterSpacing)
          break
        case 'ignore':
          break
      }
    }
  }

  try {
    map.setProjection({ type: projection })
    if (projection === 'globe') {
      map.setSky(theme.sky)
    } else {
      map.setSky({ 'atmosphere-blend': 0 })
    }
  } catch {
    // Some custom styles may not support sky/projection during transition
  }

  applyRouteAndNodeTheme(map, themeId, visualScale)
}

export function registerRococoNodeImages(map: maplibregl.Map): void {
  if (typeof document === 'undefined') return

  const createDiamond = (size: number, fill: string, stroke: string, pearl: string): ImageData | null => {
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    const c = size / 2
    const r = size * 0.36
    ctx.clearRect(0, 0, size, size)

    ctx.beginPath()
    ctx.moveTo(c, c - r)
    ctx.lineTo(c + r, c)
    ctx.lineTo(c, c + r)
    ctx.lineTo(c - r, c)
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = 2.4
    ctx.strokeStyle = stroke
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(c, c, r * 0.28, 0, Math.PI * 2)
    ctx.fillStyle = pearl
    ctx.fill()

    return ctx.getImageData(0, 0, size, size)
  }

  try {
    if (!map.hasImage(ROCOCO_DIAMOND_VISITED_IMAGE_ID)) {
      const img = createDiamond(28, '#FFFBF8', '#C9A25B', '#E4B4B8')
      if (img) {
        map.addImage(ROCOCO_DIAMOND_VISITED_IMAGE_ID, img, { pixelRatio: 2 })
      }
    }
    if (!map.hasImage(ROCOCO_DIAMOND_ACTIVE_IMAGE_ID)) {
      const img = createDiamond(36, '#E4B4B8', '#C9A25B', '#FFFBF8')
      if (img) {
        map.addImage(ROCOCO_DIAMOND_ACTIVE_IMAGE_ID, img, { pixelRatio: 2 })
      }
    }
  } catch {
    // Ignore if map style is not ready
  }
}

export async function preloadThemeFonts(
  themeId: ThemeId,
  extraText: string = ''
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return
  const theme = THEME_CONFIGS[themeId]
  const sampleText = `台北東京淺草晴空塔溫哥華台灣日本美國法國英國景點日期時間${extraText}`
  try {
    await Promise.allSettled(
      theme.fonts.preloadSpecs.map((spec) => document.fonts.load(spec, sampleText))
    )
    await document.fonts.ready
  } catch {
    // Non-fatal in headless environments without font loader
  }
}
