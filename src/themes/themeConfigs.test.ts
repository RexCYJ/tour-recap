import { describe, expect, it, vi } from 'vitest'
import type maplibregl from 'maplibre-gl'
import {
  NODES_ACTIVE_INNER_LAYER_ID,
  NODES_ROCOCO_SYMBOL_LAYER_ID,
  NODES_VISITED_INNER_LAYER_ID,
  NODES_VISITED_LAYER_ID,
  applyMapTheme,
  classifyMapLayer
} from './applyMapTheme'
import { DIARY_WASHI_COLORS, THEME_CONFIGS, getDiarySeededStyle } from './themeConfigs'
import type { ThemeId } from '@shared/types/project'

const ALL_THEMES: ThemeId[] = ['original', 'tech', 'diary', 'retro', 'rococo']

function createMockMap(
  layers: Array<{
    id: string
    type: string
    'source-layer'?: string
    layout?: Record<string, unknown>
    paint?: Record<string, unknown>
  }>
) {
  const layerIds = new Set(layers.map((l) => l.id))
  let glyphs: string | null = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf'

  const setPaintProperty = vi.fn()
  const setLayoutProperty = vi.fn()
  const setFilter = vi.fn()
  const setProjection = vi.fn()
  const setSky = vi.fn()
  const setGlyphs = vi.fn((url: string | null) => {
    glyphs = url
  })

  const map = {
    getGlyphs: vi.fn(() => glyphs),
    setGlyphs,
    getStyle: vi.fn(() => ({ layers })),
    getLayer: vi.fn((id: string) => (layerIds.has(id) ? { id } : undefined)),
    setPaintProperty,
    setLayoutProperty,
    setFilter,
    setProjection,
    setSky
  } as unknown as maplibregl.Map

  return { map, setPaintProperty, setLayoutProperty, setFilter, setProjection, setSky, setGlyphs }
}

describe('themeConfigs & applyMapTheme (Phase 4)', () => {
  it('defines complete palette, font, sky, route, card, and HUD configs for all 4 themes', () => {
    for (const id of ALL_THEMES) {
      const cfg = THEME_CONFIGS[id]
      expect(cfg.id).toBe(id)
      expect(cfg.mapPalette.background).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(cfg.mapPalette.water).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(cfg.mapPalette.land).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(cfg.mapPalette.label).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(cfg.mapPalette.labelHalo).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(cfg.fonts.mapTextFont.length).toBeGreaterThanOrEqual(1)
      expect(cfg.fonts.localIdeographFontFamily.length).toBeGreaterThan(0)
      expect(cfg.sky['atmosphere-blend']).toBeGreaterThan(0)
      expect(cfg.sky['atmosphere-blend']).toBeLessThanOrEqual(1)
    }

    expect(THEME_CONFIGS.original.preserveBaseMapStyle).toBe(true)
    expect(THEME_CONFIGS.tech.mapPalette.background).toBe('#050814')
    expect(THEME_CONFIGS.diary.routes.separateSeaMode).toBe(true)
    expect(THEME_CONFIGS.retro.atmosphere.grainOpacity).toBeCloseTo(0.14, 4)
    expect(THEME_CONFIGS.rococo.fonts.labelLetterSpacing).toBeCloseTo(0.08, 4)
    expect(THEME_CONFIGS.rococo.nodes.kind).toBe('diamond-pearl')
    expect(THEME_CONFIGS.retro.nodes.kind).toBe('double-ring')
  })

  it('computes deterministic diary Polaroid tilt and washi tape from nodeId seed', () => {
    const a1 = getDiarySeededStyle('node-taipei-101')
    const a2 = getDiarySeededStyle('node-taipei-101')
    const b = getDiarySeededStyle('node-tokyo-skytree')

    expect(a1).toEqual(a2)
    expect(a1.rotationDeg).toBeGreaterThanOrEqual(-3.5)
    expect(a1.rotationDeg).toBeLessThanOrEqual(3.5)
    expect(b.rotationDeg).toBeGreaterThanOrEqual(-3.5)
    expect(b.rotationDeg).toBeLessThanOrEqual(3.5)
    expect(DIARY_WASHI_COLORS).toContain(a1.tapeColor)
    expect([0, 1, 2]).toContain(a1.tapeIndex)
  })

  it('classifies OpenFreeMap semantic layers accurately and ignores tour-* overlays', () => {
    expect(classifyMapLayer({ id: 'background', type: 'background' })).toBe('background')
    expect(classifyMapLayer({ id: 'water', type: 'fill', 'source-layer': 'water' })).toBe('water')
    expect(classifyMapLayer({ id: 'waterway', type: 'line', 'source-layer': 'waterway' })).toBe('waterway')
    expect(classifyMapLayer({ id: 'park', type: 'fill', 'source-layer': 'park' })).toBe('landcover')
    expect(classifyMapLayer({ id: 'landuse_residential', type: 'fill', 'source-layer': 'landuse' })).toBe('landuse')
    expect(classifyMapLayer({ id: 'building', type: 'fill', 'source-layer': 'building' })).toBe('building')
    expect(classifyMapLayer({ id: 'highway_major_casing', type: 'line', 'source-layer': 'transportation' })).toBe('road-casing')
    expect(classifyMapLayer({ id: 'highway_major_inner', type: 'line', 'source-layer': 'transportation' })).toBe('road')
    expect(classifyMapLayer({ id: 'boundary_country', type: 'line', 'source-layer': 'boundary' })).toBe('boundary')
    expect(classifyMapLayer({ id: 'water_name_ocean', type: 'symbol', 'source-layer': 'water_name', layout: { 'text-field': '{name}' } })).toBe('water-label')
    expect(classifyMapLayer({ id: 'place_city', type: 'symbol', 'source-layer': 'place', layout: { 'text-field': '{name}' } })).toBe('label')
    expect(classifyMapLayer({ id: 'tour-active-ground-line', type: 'line' })).toBe('ignore')
  })

  it('applies map theme cleanly in both globe and mercator modes and switches glyphs to local rendering', () => {
    const sampleLayers = [
      { id: 'bg', type: 'background' },
      { id: 'water', type: 'fill', 'source-layer': 'water' },
      { id: 'park', type: 'fill', 'source-layer': 'park' },
      { id: 'road_casing', type: 'line', 'source-layer': 'transportation' },
      { id: 'road_inner', type: 'line', 'source-layer': 'transportation' },
      { id: 'admin_border', type: 'line', 'source-layer': 'boundary' },
      { id: 'place_city', type: 'symbol', 'source-layer': 'place', layout: { 'text-field': '{name}' } },
      { id: 'tour-active-ground-line', type: 'line' },
      { id: NODES_VISITED_LAYER_ID, type: 'circle' },
      { id: NODES_VISITED_INNER_LAYER_ID, type: 'circle' },
      { id: NODES_ACTIVE_INNER_LAYER_ID, type: 'circle' },
      { id: NODES_ROCOCO_SYMBOL_LAYER_ID, type: 'symbol' }
    ]

    for (const themeId of ALL_THEMES) {
      const mockGlobe = createMockMap(sampleLayers)
      applyMapTheme(mockGlobe.map, themeId, 'globe')
      expect(mockGlobe.setGlyphs).toHaveBeenCalledWith(null)
      expect(mockGlobe.setProjection).toHaveBeenCalledWith({ type: 'globe' })
      expect(mockGlobe.setSky).toHaveBeenCalledWith(THEME_CONFIGS[themeId].sky)
      if (!THEME_CONFIGS[themeId].preserveBaseMapStyle) {
        expect(mockGlobe.setPaintProperty).toHaveBeenCalledWith(
          'bg',
          'background-color',
          THEME_CONFIGS[themeId].mapPalette.land
        )
      }
      expect(mockGlobe.setLayoutProperty).toHaveBeenCalledWith(
        'place_city',
        'text-font',
        THEME_CONFIGS[themeId].fonts.mapTextFont
      )

      const mockMercator = createMockMap(sampleLayers)
      applyMapTheme(mockMercator.map, themeId, 'mercator')
      expect(mockMercator.setProjection).toHaveBeenCalledWith({ type: 'mercator' })
      expect(mockMercator.setSky).toHaveBeenCalledWith({ 'atmosphere-blend': 0 })
    }

    // Double-ring inner layers visible only for retro; diamond symbol visible only for rococo
    const retroMock = createMockMap(sampleLayers)
    applyMapTheme(retroMock.map, 'retro', 'globe')
    expect(retroMock.setLayoutProperty).toHaveBeenCalledWith(
      NODES_VISITED_INNER_LAYER_ID,
      'visibility',
      'visible'
    )
    expect(retroMock.setLayoutProperty).toHaveBeenCalledWith(
      NODES_ROCOCO_SYMBOL_LAYER_ID,
      'visibility',
      'none'
    )

    const rococoMock = createMockMap(sampleLayers)
    applyMapTheme(rococoMock.map, 'rococo', 'globe')
    expect(rococoMock.setLayoutProperty).toHaveBeenCalledWith(
      NODES_ROCOCO_SYMBOL_LAYER_ID,
      'visibility',
      'visible'
    )
    expect(rococoMock.setLayoutProperty).toHaveBeenCalledWith(
      NODES_VISITED_LAYER_ID,
      'visibility',
      'none'
    )
  })

  it('restores original base map paint properties losslessly when switching back from a styled theme', () => {
    const layers = [
      { id: 'bg', type: 'background', paint: { 'background-color': '#f2f3f0' } },
      { id: 'water', type: 'fill', 'source-layer': 'water', paint: { 'fill-color': '#c2c8ca' } },
      { id: 'road_inner', type: 'line', 'source-layer': 'transportation', paint: { 'line-color': '#ffffff' } },
      {
        id: 'place_city',
        type: 'symbol',
        'source-layer': 'place',
        layout: { 'text-field': '{name}' },
        paint: { 'text-color': '#444444', 'text-halo-color': '#ffffff', 'text-halo-width': 1 }
      }
    ]

    const mock = createMockMap(layers)
    applyMapTheme(mock.map, 'tech', 'globe')
    expect(mock.setPaintProperty).toHaveBeenCalledWith('bg', 'background-color', '#0F172A')
    expect(mock.setPaintProperty).toHaveBeenCalledWith('water', 'fill-color', '#081020')

    mock.setPaintProperty.mockClear()
    applyMapTheme(mock.map, 'original', 'globe')
    expect(mock.setPaintProperty).toHaveBeenCalledWith('bg', 'background-color', '#f2f3f0')
    expect(mock.setPaintProperty).toHaveBeenCalledWith('water', 'fill-color', '#c2c8ca')
    expect(mock.setPaintProperty).toHaveBeenCalledWith('road_inner', 'line-color', '#ffffff')
    expect(mock.setPaintProperty).toHaveBeenCalledWith('place_city', 'text-color', '#444444')
    expect(mock.setPaintProperty).toHaveBeenCalledWith('place_city', 'text-halo-color', '#ffffff')
  })
})
