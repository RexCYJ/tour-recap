import { deterministicHash01 } from '@shared/engine/sphericalMath'
import type { ThemeId } from '@shared/types/project'

export interface RouteLineStyle {
  color: string
  width: number
  blur: number
  opacity: number
  dasharray?: number[]
  cap: 'round' | 'butt' | 'square'
}

export interface RouteLayerPair {
  underlay: RouteLineStyle
  core: RouteLineStyle
}

export interface ThemeNodeStyle {
  kind: 'glow-circle' | 'dashed-pin' | 'double-ring' | 'diamond-pearl'
  visitedColor: string
  visitedStroke: string
  visitedInner?: string
  visitedRadius: number
  activeColor: string
  activeStroke: string
  activeInner?: string
  activeRadius: number
}

export interface ThemeMapPalette {
  background: string
  water: string
  land: string
  landSubtle: string
  landcover: string
  building: string
  buildingOutline: string
  road: string
  roadCasing: string
  boundary: string
  label: string
  labelHalo: string
  waterLabel: string
}

export interface ThemeSkyConfig {
  'sky-color': string
  'horizon-color': string
  'fog-color': string
  'atmosphere-blend': number
}

export interface ThemeFontsConfig {
  body: string
  heading: string
  mono: string
  latin: string
  mapTextFont: string[]
  localIdeographFontFamily: string
  labelLetterSpacing: number
  bodyWeight: number
  headingWeight: number
  preloadSpecs: string[]
}

export interface ThemeVehiclePalette {
  accent: string
  fill: string
  stroke: string
  badgeBg: string
}

export interface ThemeHudStyle {
  tagLabel: string
  background: string
  border: string
  borderRadius: string
  boxShadow: string
  textColor: string
  subtextColor: string
  accentColor: string
  fontFamily: string
  headingFontFamily: string
  subFontFamily: string
  letterSpacing: string
  tagFontPx: number
  placeFontPx: number
  subFontPx: number
}

export interface ThemeCardStyle {
  frameBackground: string
  border: string
  innerBorder?: string
  borderRadius: string
  boxShadow: string
  clipPath?: string
  captionColor: string
  subtextColor: string
  badgeBackground: string
  badgeBorder: string
  badgeTextColor: string
  imageFilter: string
  captionFontFamily: string
  subFontFamily: string
  letterSpacing: string
  bottomCaptionMinPx: number
  bodyFontWeight: number
  placeFontScale: number
  subFontScale: number
  badgeFontScale: number
  extraBottomPadPx: number
  captionInsetX: number
}

export interface ThemeTransitionConfig {
  fadeInSec: number
  fadeOutSec: number
  kind: 'original-fade' | 'tech-zoom' | 'diary-bounce' | 'retro-fade' | 'rococo-float'
}

export interface ThemeEditMarkerStyle {
  photoClass: string
  waypointClass: string
  activeRingClass: string
}

export interface ThemeConfig {
  id: ThemeId
  label: string
  shortLabel: string
  preserveBaseMapStyle?: boolean
  fonts: ThemeFontsConfig
  mapPalette: ThemeMapPalette
  sky: ThemeSkyConfig
  routes: {
    completedGround: RouteLayerPair
    completedAirSea: RouteLayerPair
    activeGround: RouteLayerPair
    activeAirSea: RouteLayerPair
    separateSeaMode: boolean
  }
  nodes: ThemeNodeStyle
  vehicle: ThemeVehiclePalette
  editMarker: ThemeEditMarkerStyle
  hud: ThemeHudStyle
  card: ThemeCardStyle
  atmosphere: {
    vignetteGradient: string
    grainOpacity: number
  }
  transition: ThemeTransitionConfig
}

export const DIARY_WASHI_COLORS = ['#EBB48C', '#B8CBB8', '#C5D6E0'] as const

export interface DiarySeededStyle {
  rotationDeg: number
  tapeIndex: 0 | 1 | 2
  tapeColor: (typeof DIARY_WASHI_COLORS)[number]
  tapeTiltDeg: number
}

/**
 * Deterministic per-node Polaroid tilt and washi tape selection (no Math.random()).
 */
export function getDiarySeededStyle(nodeId: string): DiarySeededStyle {
  const hRot = deterministicHash01(`${nodeId}:tilt`)
  const hTape = deterministicHash01(`${nodeId}:tape`)
  const hTapeTilt = deterministicHash01(`${nodeId}:tape-tilt`)
  const tapeIndex = Math.min(2, Math.floor(hTape * 3)) as 0 | 1 | 2
  return {
    rotationDeg: Math.round((hRot * 7 - 3.5) * 100) / 100,
    tapeIndex,
    tapeColor: DIARY_WASHI_COLORS[tapeIndex],
    tapeTiltDeg: Math.round((hTapeTilt * 6 - 3) * 100) / 100
  }
}

export const THEME_CONFIGS: Record<ThemeId, ThemeConfig> = {
  original: {
    id: 'original',
    label: '原版風格',
    shortLabel: '原版',
    preserveBaseMapStyle: true,
    fonts: {
      body: '"Noto Sans TC", "Microsoft JhengHei", sans-serif',
      heading: '"JetBrains Mono", "Noto Sans TC", sans-serif',
      mono: '"JetBrains Mono", monospace',
      latin: '"JetBrains Mono", monospace',
      mapTextFont: ['Noto Sans TC', 'JetBrains Mono'],
      localIdeographFontFamily: '"Noto Sans TC", "Microsoft JhengHei"',
      labelLetterSpacing: 0.01,
      bodyWeight: 500,
      headingWeight: 700,
      preloadSpecs: [
        '400 24px "Noto Sans TC"',
        '700 24px "Noto Sans TC"',
        '400 16px "JetBrains Mono"',
        '600 16px "JetBrains Mono"'
      ]
    },
    mapPalette: {
      background: '#E8ECF2',
      water: '#B8D4E8',
      land: '#F4F5F7',
      landSubtle: '#ECEEF2',
      landcover: '#DCEAD7',
      building: '#E2E5EB',
      buildingOutline: '#D0D5DF',
      road: '#FFFFFF',
      roadCasing: '#D5DAE3',
      boundary: '#94A3B8',
      label: '#334155',
      labelHalo: '#FFFFFF',
      waterLabel: '#475569'
    },
    sky: {
      'sky-color': '#CFE4F7',
      'horizon-color': '#F2F8FD',
      'fog-color': '#F5F7FA',
      'atmosphere-blend': 0.55
    },
    routes: {
      separateSeaMode: false,
      completedGround: {
        underlay: { color: '#FFFFFF', width: 5, blur: 0, opacity: 0.85, cap: 'round' },
        core: { color: '#3B82F6', width: 2.4, blur: 0, opacity: 0.9, cap: 'round' }
      },
      completedAirSea: {
        underlay: { color: '#FFFFFF', width: 5, blur: 0, opacity: 0.85, cap: 'round' },
        core: {
          color: '#0284C7',
          width: 2.4,
          blur: 0,
          opacity: 0.9,
          dasharray: [3, 2],
          cap: 'round'
        }
      },
      activeGround: {
        underlay: { color: '#FFFFFF', width: 6, blur: 0, opacity: 0.92, cap: 'round' },
        core: { color: '#2563EB', width: 3, blur: 0, opacity: 1, cap: 'round' }
      },
      activeAirSea: {
        underlay: { color: '#FFFFFF', width: 6, blur: 0, opacity: 0.92, cap: 'round' },
        core: {
          color: '#0284C7',
          width: 2.8,
          blur: 0,
          opacity: 1,
          dasharray: [3, 2],
          cap: 'round'
        }
      }
    },
    nodes: {
      kind: 'glow-circle',
      visitedColor: '#3B82F6',
      visitedStroke: '#FFFFFF',
      visitedRadius: 5.5,
      activeColor: '#2563EB',
      activeStroke: '#FFFFFF',
      activeRadius: 8
    },
    vehicle: {
      accent: '#2563EB',
      fill: '#FFFFFF',
      stroke: '#1E3A8A',
      badgeBg: 'rgba(255, 255, 255, 0.96)'
    },
    editMarker: {
      photoClass: 'bg-blue-600 text-white border-white',
      waypointClass: 'bg-sky-500 text-white border-white',
      activeRingClass: 'ring-blue-400 shadow-[0_4px_14px_rgba(37,99,235,0.45)]'
    },
    hud: {
      tagLabel: 'ORIGINAL · 原版',
      background: 'rgba(255, 255, 255, 0.92)',
      border: '1px solid rgba(148, 163, 184, 0.55)',
      borderRadius: '8px',
      boxShadow: '0 8px 20px rgba(15, 23, 42, 0.14)',
      textColor: '#0F172A',
      subtextColor: '#475569',
      accentColor: '#2563EB',
      fontFamily: '"Noto Sans TC", "Microsoft JhengHei", sans-serif',
      headingFontFamily: '"JetBrains Mono", "Noto Sans TC", monospace',
      subFontFamily: '"JetBrains Mono", monospace',
      letterSpacing: '0.01em',
      tagFontPx: 11,
      placeFontPx: 14,
      subFontPx: 11
    },
    card: {
      frameBackground: '#FFFFFF',
      border: '1px solid rgba(148, 163, 184, 0.45)',
      borderRadius: '8px',
      boxShadow: '0 12px 28px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.08)',
      captionColor: '#0F172A',
      subtextColor: '#475569',
      badgeBackground: 'rgba(37, 99, 235, 0.12)',
      badgeBorder: '1px solid rgba(37, 99, 235, 0.35)',
      badgeTextColor: '#1D4ED8',
      imageFilter: 'none',
      captionFontFamily: '"Noto Sans TC", "Microsoft JhengHei", sans-serif',
      subFontFamily: '"JetBrains Mono", monospace',
      letterSpacing: '0.01em',
      bottomCaptionMinPx: 32,
      bodyFontWeight: 700,
      placeFontScale: 1.0,
      subFontScale: 1.0,
      badgeFontScale: 1.0,
      extraBottomPadPx: 4,
      captionInsetX: 4
    },
    atmosphere: {
      vignetteGradient: 'none',
      grainOpacity: 0
    },
    transition: {
      fadeInSec: 0.24,
      fadeOutSec: 0.2,
      kind: 'original-fade'
    }
  },

  tech: {
    id: 'tech',
    label: '科技風格',
    shortLabel: '科技',
    fonts: {
      body: '"Noto Sans TC", "Microsoft JhengHei", sans-serif',
      heading: '"JetBrains Mono", "Noto Sans TC", sans-serif',
      mono: '"JetBrains Mono", monospace',
      latin: '"JetBrains Mono", monospace',
      mapTextFont: ['Noto Sans TC', 'JetBrains Mono'],
      localIdeographFontFamily: '"Noto Sans TC", "Microsoft JhengHei"',
      labelLetterSpacing: 0.02,
      bodyWeight: 400,
      headingWeight: 700,
      preloadSpecs: [
        '400 24px "Noto Sans TC"',
        '700 24px "Noto Sans TC"',
        '400 16px "JetBrains Mono"',
        '600 16px "JetBrains Mono"'
      ]
    },
    mapPalette: {
      background: '#050814',
      water: '#081020',
      land: '#0F172A',
      landSubtle: '#121D33',
      landcover: '#16223A',
      building: '#162033',
      buildingOutline: '#24324B',
      road: '#1E293B',
      roadCasing: '#0B1221',
      boundary: '#334155',
      label: '#94A3B8',
      labelHalo: '#050814',
      waterLabel: '#64748B'
    },
    sky: {
      'sky-color': '#030712',
      'horizon-color': '#00B8D9',
      'fog-color': '#081020',
      'atmosphere-blend': 0.85
    },
    routes: {
      separateSeaMode: false,
      completedGround: {
        underlay: { color: '#00F0FF', width: 7.5, blur: 6, opacity: 0.32, cap: 'round' },
        core: { color: '#BAE6FD', width: 2.2, blur: 0, opacity: 0.88, cap: 'round' }
      },
      completedAirSea: {
        underlay: { color: '#3B82F6', width: 7.5, blur: 6, opacity: 0.32, cap: 'round' },
        core: {
          color: '#93C5FD',
          width: 2.2,
          blur: 0,
          opacity: 0.86,
          dasharray: [3, 2],
          cap: 'round'
        }
      },
      activeGround: {
        underlay: { color: '#00F0FF', width: 8, blur: 6, opacity: 0.45, cap: 'round' },
        core: { color: '#E0FFFF', width: 2.5, blur: 0, opacity: 1, cap: 'round' }
      },
      activeAirSea: {
        underlay: { color: '#3B82F6', width: 8, blur: 6, opacity: 0.48, cap: 'round' },
        core: {
          color: '#93C5FD',
          width: 2.5,
          blur: 0,
          opacity: 0.98,
          dasharray: [3, 2],
          cap: 'round'
        }
      }
    },
    nodes: {
      kind: 'glow-circle',
      visitedColor: '#0EA5E9',
      visitedStroke: '#E0F2FE',
      visitedRadius: 5.5,
      activeColor: '#00F0FF',
      activeStroke: '#FFFFFF',
      activeRadius: 8
    },
    vehicle: {
      accent: '#00F0FF',
      fill: '#E0FFFF',
      stroke: '#050814',
      badgeBg: 'rgba(10, 15, 30, 0.92)'
    },
    editMarker: {
      photoClass: 'bg-cyan-400 text-slate-950 border-cyan-100',
      waypointClass: 'bg-blue-500 text-white border-blue-200',
      activeRingClass: 'ring-cyan-300 shadow-[0_0_20px_rgba(0,240,255,0.8)]'
    },
    hud: {
      tagLabel: 'TECH · 科技',
      background: 'rgba(10, 15, 30, 0.78)',
      border: '1px solid rgba(0, 240, 255, 0.75)',
      borderRadius: '2px',
      boxShadow: '0 0 18px rgba(0, 240, 255, 0.2), inset 0 0 12px rgba(0, 240, 255, 0.08)',
      textColor: '#E2F1FF',
      subtextColor: '#7DD3FC',
      accentColor: '#00F0FF',
      fontFamily: '"Noto Sans TC", "Microsoft JhengHei", sans-serif',
      headingFontFamily: '"JetBrains Mono", "Noto Sans TC", monospace',
      subFontFamily: '"JetBrains Mono", monospace',
      letterSpacing: '0.02em',
      tagFontPx: 11,
      placeFontPx: 14,
      subFontPx: 11
    },
    card: {
      frameBackground: 'rgba(10, 15, 30, 0.9)',
      border: '1px solid rgba(0, 240, 255, 0.75)',
      borderRadius: '0px',
      boxShadow: '0 0 24px rgba(0, 240, 255, 0.24)',
      clipPath:
        'polygon(12px 0, calc(100% - 12px) 0, 100% 12px, 100% calc(100% - 12px), calc(100% - 12px) 100%, 12px 100%, 0 calc(100% - 12px), 0 12px)',
      captionColor: '#E2F1FF',
      subtextColor: '#7DD3FC',
      badgeBackground: 'rgba(0, 240, 255, 0.18)',
      badgeBorder: '1px solid rgba(0, 240, 255, 0.65)',
      badgeTextColor: '#E0FFFF',
      imageFilter: 'contrast(1.03) saturate(1.04)',
      captionFontFamily: '"Noto Sans TC", "Microsoft JhengHei", sans-serif',
      subFontFamily: '"JetBrains Mono", monospace',
      letterSpacing: '0.02em',
      bottomCaptionMinPx: 32,
      bodyFontWeight: 700,
      placeFontScale: 1.0,
      subFontScale: 1.0,
      badgeFontScale: 1.0,
      extraBottomPadPx: 6,
      captionInsetX: 12
    },
    atmosphere: {
      vignetteGradient:
        'radial-gradient(ellipse at center, transparent 58%, rgba(3, 7, 18, 0.42) 100%)',
      grainOpacity: 0
    },
    transition: {
      fadeInSec: 0.18,
      fadeOutSec: 0.18,
      kind: 'tech-zoom'
    }
  },

  diary: {
    id: 'diary',
    label: '日記風格',
    shortLabel: '日記',
    fonts: {
      body: '"LXGW WenKai TC", "Noto Sans TC", sans-serif',
      heading: '"ChenYuluoyan", "LXGW WenKai TC", cursive',
      mono: '"Caveat", "LXGW WenKai TC", cursive',
      latin: '"Caveat", "LXGW WenKai TC", cursive',
      mapTextFont: ['LXGW WenKai TC', 'Caveat'],
      localIdeographFontFamily: '"LXGW WenKai TC", "Noto Sans TC"',
      labelLetterSpacing: 0.03,
      bodyWeight: 400,
      headingWeight: 400,
      preloadSpecs: [
        '400 24px "LXGW WenKai TC"',
        '700 24px "LXGW WenKai TC"',
        '400 24px "ChenYuluoyan"',
        '400 20px "Caveat"'
      ]
    },
    mapPalette: {
      background: '#FAF6EE',
      water: '#DCECF2',
      land: '#F7F3E8',
      landSubtle: '#F2ECE0',
      landcover: '#DCE7D5',
      building: '#EFE8D8',
      buildingOutline: '#DFD4BC',
      road: '#FFFFFF',
      roadCasing: '#E6DEC8',
      boundary: '#C4B59D',
      label: '#5C5248',
      labelHalo: '#FAF6EE',
      waterLabel: '#5A7B8A'
    },
    sky: {
      'sky-color': '#E6F0F5',
      'horizon-color': '#FFF6E5',
      'fog-color': '#FAF6EE',
      'atmosphere-blend': 0.55
    },
    routes: {
      separateSeaMode: true,
      completedGround: {
        underlay: { color: '#FFFFFF', width: 5, blur: 0, opacity: 0.72, cap: 'round' },
        core: {
          color: '#D96B43',
          width: 2.6,
          blur: 0,
          opacity: 0.88,
          dasharray: [2.2, 2.2],
          cap: 'round'
        }
      },
      completedAirSea: {
        underlay: { color: '#FFFFFF', width: 5, blur: 0, opacity: 0.72, cap: 'round' },
        core: {
          color: '#4A7C7E',
          width: 2.6,
          blur: 0,
          opacity: 0.88,
          dasharray: [2.6, 2.2],
          cap: 'round'
        }
      },
      activeGround: {
        underlay: { color: '#FFFFFF', width: 5, blur: 0, opacity: 0.75, cap: 'round' },
        core: {
          color: '#D96B43',
          width: 3,
          blur: 0,
          opacity: 1,
          dasharray: [2.2, 2.2],
          cap: 'round'
        }
      },
      activeAirSea: {
        underlay: { color: '#FFFFFF', width: 5, blur: 0, opacity: 0.75, cap: 'round' },
        core: {
          color: '#4A7C7E',
          width: 3,
          blur: 0,
          opacity: 1,
          dasharray: [2.6, 2.2],
          cap: 'round'
        }
      }
    },
    nodes: {
      kind: 'dashed-pin',
      visitedColor: '#D96B43',
      visitedStroke: '#FFFDF9',
      visitedRadius: 5.5,
      activeColor: '#D96B43',
      activeStroke: '#FFFDF9',
      activeRadius: 8
    },
    vehicle: {
      accent: '#D96B43',
      fill: '#FFFDF9',
      stroke: '#4A4036',
      badgeBg: 'rgba(255, 252, 245, 0.96)'
    },
    editMarker: {
      photoClass: 'bg-[#D96B43] text-[#FFFDF9] border-[#FFFDF9]',
      waypointClass: 'bg-[#4A7C7E] text-[#FFFDF9] border-[#FFFDF9]',
      activeRingClass: 'ring-[#EBB48C] shadow-[0_4px_14px_rgba(217,107,67,0.45)]'
    },
    hud: {
      tagLabel: 'DIARY · 日記',
      background: 'rgba(255, 252, 245, 0.94)',
      border: '1.5px dashed #CBBBA0',
      borderRadius: '8px',
      boxShadow: '0 6px 18px rgba(74, 64, 54, 0.14)',
      textColor: '#4A4036',
      subtextColor: '#7C6D5D',
      accentColor: '#D96B43',
      fontFamily: '"LXGW WenKai TC", "Noto Sans TC", sans-serif',
      headingFontFamily: '"ChenYuluoyan", "LXGW WenKai TC", cursive',
      subFontFamily: '"Caveat", "LXGW WenKai TC", cursive',
      letterSpacing: '0.02em',
      tagFontPx: 15,
      placeFontPx: 17,
      subFontPx: 15
    },
    card: {
      frameBackground: '#FFFDF9',
      border: '1px solid #E6DEC8',
      borderRadius: '3px',
      boxShadow: '0 14px 28px rgba(74, 64, 54, 0.22), 0 2px 6px rgba(74, 64, 54, 0.12)',
      captionColor: '#4A4036',
      subtextColor: '#7C6D5D',
      badgeBackground: 'rgba(217, 107, 67, 0.14)',
      badgeBorder: '1px solid rgba(217, 107, 67, 0.4)',
      badgeTextColor: '#B84E28',
      imageFilter: 'saturate(0.96) contrast(0.99)',
      captionFontFamily: '"ChenYuluoyan", "LXGW WenKai TC", cursive',
      subFontFamily: '"Caveat", "LXGW WenKai TC", cursive',
      letterSpacing: '0.02em',
      bottomCaptionMinPx: 36,
      bodyFontWeight: 400,
      placeFontScale: 1.48,
      subFontScale: 1.42,
      badgeFontScale: 1.25,
      extraBottomPadPx: 6,
      captionInsetX: 4
    },
    atmosphere: {
      vignetteGradient:
        'radial-gradient(ellipse at center, transparent 68%, rgba(196, 181, 157, 0.18) 100%)',
      grainOpacity: 0
    },
    transition: {
      fadeInSec: 0.28,
      fadeOutSec: 0.2,
      kind: 'diary-bounce'
    }
  },

  retro: {
    id: 'retro',
    label: '復古風格',
    shortLabel: '復古',
    fonts: {
      body: '"Noto Serif TC", serif',
      heading: '"Playfair Display", "Noto Serif TC", serif',
      mono: '"Special Elite", "Noto Serif TC", monospace',
      latin: '"Playfair Display", "Noto Serif TC", serif',
      mapTextFont: ['Noto Serif TC', 'Playfair Display'],
      localIdeographFontFamily: '"Noto Serif TC"',
      labelLetterSpacing: 0.03,
      bodyWeight: 500,
      headingWeight: 700,
      preloadSpecs: [
        '500 24px "Noto Serif TC"',
        '700 24px "Noto Serif TC"',
        '700 18px "Playfair Display"',
        '400 16px "Special Elite"'
      ]
    },
    mapPalette: {
      background: '#DFCFAF',
      water: '#CBB994',
      land: '#E6D7B9',
      landSubtle: '#DECBA7',
      landcover: '#CFC59F',
      building: '#D9C7A3',
      buildingOutline: '#B89F74',
      road: '#B89F74',
      roadCasing: '#9A7F55',
      boundary: '#7C5D3B',
      label: '#3E2D1C',
      labelHalo: '#E6D7B9',
      waterLabel: '#4E4433'
    },
    sky: {
      'sky-color': '#C4B18D',
      'horizon-color': '#E8D8B5',
      'fog-color': '#DFCFAF',
      'atmosphere-blend': 0.65
    },
    routes: {
      separateSeaMode: true,
      completedGround: {
        underlay: { color: '#F2E6CE', width: 5.5, blur: 0, opacity: 0.85, cap: 'round' },
        core: {
          color: '#8C2F2B',
          width: 2.3,
          blur: 0,
          opacity: 0.88,
          dasharray: [4, 1.8],
          cap: 'round'
        }
      },
      completedAirSea: {
        underlay: { color: '#F2E6CE', width: 5.5, blur: 0, opacity: 0.85, cap: 'round' },
        core: {
          color: '#2F4F4F',
          width: 2.3,
          blur: 0,
          opacity: 0.88,
          dasharray: [4, 1.8],
          cap: 'round'
        }
      },
      activeGround: {
        underlay: { color: '#F2E6CE', width: 5.5, blur: 0, opacity: 0.92, cap: 'round' },
        core: {
          color: '#8C2F2B',
          width: 2.5,
          blur: 0,
          opacity: 1,
          dasharray: [4, 1.8],
          cap: 'round'
        }
      },
      activeAirSea: {
        underlay: { color: '#F2E6CE', width: 5.5, blur: 0, opacity: 0.92, cap: 'round' },
        core: {
          color: '#2F4F4F',
          width: 2.5,
          blur: 0,
          opacity: 1,
          dasharray: [4, 1.8],
          cap: 'round'
        }
      }
    },
    nodes: {
      kind: 'double-ring',
      visitedColor: '#E6D7B9',
      visitedStroke: '#8C2F2B',
      visitedInner: '#8C2F2B',
      visitedRadius: 6,
      activeColor: '#F4EBD9',
      activeStroke: '#8C2F2B',
      activeInner: '#8C2F2B',
      activeRadius: 8.5
    },
    vehicle: {
      accent: '#8C2F2B',
      fill: '#F4EBD9',
      stroke: '#382818',
      badgeBg: 'rgba(235, 222, 195, 0.96)'
    },
    editMarker: {
      photoClass: 'bg-[#8C2F2B] text-[#F4EBD9] border-[#F2E6CE]',
      waypointClass: 'bg-[#2F4F4F] text-[#F4EBD9] border-[#F2E6CE]',
      activeRingClass: 'ring-[#5C442A] shadow-[0_4px_14px_rgba(56,40,24,0.45)]'
    },
    hud: {
      tagLabel: 'RETRO · 復古',
      background: 'rgba(235, 222, 195, 0.92)',
      border: '3px double #5C442A',
      borderRadius: '2px',
      boxShadow: '0 6px 18px rgba(56, 40, 24, 0.25)',
      textColor: '#382818',
      subtextColor: '#5C442A',
      accentColor: '#8C2F2B',
      fontFamily: '"Noto Serif TC", serif',
      headingFontFamily: '"Playfair Display", "Noto Serif TC", serif',
      subFontFamily: '"Special Elite", "Noto Serif TC", monospace',
      letterSpacing: '0.03em',
      tagFontPx: 11,
      placeFontPx: 14,
      subFontPx: 11
    },
    card: {
      frameBackground: '#F4EBD9',
      border: '1.5px solid #B59E7B',
      innerBorder: '1px solid #B59E7B',
      borderRadius: '2px',
      boxShadow: '0 14px 28px rgba(56, 40, 24, 0.28), inset 0 0 18px rgba(124, 93, 59, 0.14)',
      captionColor: '#382818',
      subtextColor: '#5C442A',
      badgeBackground: 'rgba(140, 47, 43, 0.14)',
      badgeBorder: '1px solid rgba(140, 47, 43, 0.45)',
      badgeTextColor: '#8C2F2B',
      imageFilter: 'sepia(0.28) contrast(1.06) saturate(0.84)',
      captionFontFamily: '"Noto Serif TC", serif',
      subFontFamily: '"Special Elite", "Noto Serif TC", monospace',
      letterSpacing: '0.03em',
      bottomCaptionMinPx: 32,
      bodyFontWeight: 700,
      placeFontScale: 1.0,
      subFontScale: 1.0,
      badgeFontScale: 1.0,
      extraBottomPadPx: 6,
      captionInsetX: 8
    },
    atmosphere: {
      vignetteGradient:
        'radial-gradient(ellipse at center, transparent 48%, rgba(56, 40, 24, 0.42) 100%)',
      grainOpacity: 0.14
    },
    transition: {
      fadeInSec: 0.28,
      fadeOutSec: 0.24,
      kind: 'retro-fade'
    }
  },

  rococo: {
    id: 'rococo',
    label: '洛可可風格',
    shortLabel: '洛可可',
    fonts: {
      body: '"Noto Serif TC", serif',
      heading: '"Cinzel Decorative", "Noto Serif TC", serif',
      mono: '"Cormorant Garamond", "Noto Serif TC", serif',
      latin: '"Cormorant Garamond", "Noto Serif TC", serif',
      mapTextFont: ['Noto Serif TC', 'Cormorant Garamond'],
      localIdeographFontFamily: '"Noto Serif TC"',
      labelLetterSpacing: 0.08,
      bodyWeight: 300,
      headingWeight: 700,
      preloadSpecs: [
        '200 24px "Noto Serif TC"',
        '300 24px "Noto Serif TC"',
        'italic 500 20px "Cormorant Garamond"',
        'italic 600 20px "Cormorant Garamond"',
        '700 18px "Cinzel Decorative"'
      ]
    },
    mapPalette: {
      background: '#F6EFEA',
      water: '#D6E4EC',
      land: '#FBF6F2',
      landSubtle: '#F4EAE3',
      landcover: '#E3EBE2',
      building: '#F2E8E2',
      buildingOutline: '#E2D0C7',
      road: '#EFE2DC',
      roadCasing: '#DFCDC4',
      boundary: '#D4AF6A',
      label: '#6B5A56',
      labelHalo: '#FBF6F2',
      waterLabel: '#6B7E8C'
    },
    sky: {
      'sky-color': '#DCE8F0',
      'horizon-color': '#F8DCE0',
      'fog-color': '#F6EFEA',
      'atmosphere-blend': 0.7
    },
    routes: {
      separateSeaMode: false,
      completedGround: {
        underlay: { color: '#E4B4B8', width: 6, blur: 3.5, opacity: 0.42, cap: 'round' },
        core: { color: '#C9A25B', width: 2.2, blur: 0, opacity: 0.88, cap: 'round' }
      },
      completedAirSea: {
        underlay: { color: '#E4B4B8', width: 6, blur: 3.5, opacity: 0.42, cap: 'round' },
        core: {
          color: '#C9A25B',
          width: 2.2,
          blur: 0,
          opacity: 0.88,
          dasharray: [3, 2],
          cap: 'round'
        }
      },
      activeGround: {
        underlay: { color: '#E4B4B8', width: 6.5, blur: 3.5, opacity: 0.5, cap: 'round' },
        core: { color: '#C9A25B', width: 2.5, blur: 0, opacity: 1, cap: 'round' }
      },
      activeAirSea: {
        underlay: { color: '#E4B4B8', width: 6.5, blur: 3.5, opacity: 0.5, cap: 'round' },
        core: {
          color: '#C9A25B',
          width: 2.5,
          blur: 0,
          opacity: 1,
          dasharray: [3, 2],
          cap: 'round'
        }
      }
    },
    nodes: {
      kind: 'diamond-pearl',
      visitedColor: '#FFFBF8',
      visitedStroke: '#C9A25B',
      visitedRadius: 5.5,
      activeColor: '#E4B4B8',
      activeStroke: '#C9A25B',
      activeRadius: 8
    },
    vehicle: {
      accent: '#C9A25B',
      fill: '#FFFBF8',
      stroke: '#5A4644',
      badgeBg: 'rgba(253, 248, 245, 0.96)'
    },
    editMarker: {
      photoClass: 'bg-[#FFFBF8] text-[#5A4644] border-[#C9A25B]',
      waypointClass: 'bg-[#E4B4B8] text-[#5A4644] border-[#C9A25B]',
      activeRingClass: 'ring-[#C9A25B] shadow-[0_6px_18px_rgba(228,180,184,0.65)]'
    },
    hud: {
      tagLabel: 'ROCOCO',
      background: 'rgba(253, 248, 245, 0.9)',
      border: '1px solid #C9A25B',
      borderRadius: '4px',
      boxShadow: '0 8px 24px rgba(228, 180, 184, 0.36), inset 0 0 0 2px rgba(226, 199, 142, 0.45)',
      textColor: '#5A4644',
      subtextColor: '#8C6D68',
      accentColor: '#C9A25B',
      fontFamily: '"Noto Serif TC", serif',
      headingFontFamily: '"Cinzel Decorative", "Noto Serif TC", serif',
      subFontFamily: '"Cormorant Garamond", "Noto Serif TC", serif',
      letterSpacing: '0.08em',
      tagFontPx: 11,
      placeFontPx: 14,
      subFontPx: 11
    },
    card: {
      frameBackground: '#FFFBF8',
      border: '1px solid #C9A25B',
      innerBorder: '1px solid #E2C78E',
      borderRadius: '2px',
      boxShadow: '0 14px 34px rgba(228, 180, 184, 0.46), 0 4px 12px rgba(107, 90, 86, 0.12)',
      captionColor: '#5A4644',
      subtextColor: '#8C6D68',
      badgeBackground: 'rgba(228, 180, 184, 0.28)',
      badgeBorder: '1px solid #C9A25B',
      badgeTextColor: '#5A4644',
      imageFilter: 'brightness(1.04) contrast(0.95) saturate(0.92)',
      captionFontFamily: '"Noto Serif TC", serif',
      subFontFamily: '"Cormorant Garamond", "Noto Serif TC", serif',
      letterSpacing: '0.08em',
      bottomCaptionMinPx: 32,
      bodyFontWeight: 300,
      placeFontScale: 1.0,
      subFontScale: 1.0,
      badgeFontScale: 1.0,
      extraBottomPadPx: 8,
      captionInsetX: 14
    },
    atmosphere: {
      vignetteGradient:
        'radial-gradient(ellipse at center, transparent 62%, rgba(228, 180, 184, 0.24) 100%)',
      grainOpacity: 0
    },
    transition: {
      fadeInSec: 0.36,
      fadeOutSec: 0.28,
      kind: 'rococo-float'
    }
  }
}
