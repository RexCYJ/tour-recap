import { THEME_CONFIGS } from '@themes/themeConfigs'
import type { ThemeId, TransportMode } from '@shared/types/project'

export type ActiveVehicleMode = Exclude<TransportMode, 'none'>

const MODE_GLYPH_SVG: Record<ActiveVehicleMode, string> = {
  // Top-down jet silhouette pointing North (0 deg)
  plane:
    '<path d="M12 2L14.2 8.5L21 12.2V14.2L14.2 12.4L13.8 18L16.5 19.8V21.2L12 20.2L7.5 21.2V19.8L10.2 18L9.8 12.4L3 14.2V12.2L9.8 8.5L12 2Z" />',
  // Top-down sleek boat bow pointing North (0 deg)
  boat:
    '<path d="M12 2.5C15.5 6 17 10.5 17 15.5L15.2 20.5H8.8L7 15.5C7 10.5 8.5 6 12 2.5ZM10.2 10.5V16.5H13.8V10.5L12 8.2L10.2 10.5Z" />',
  // Upright train glyph
  train:
    '<path d="M7 4C7 2.9 8.8 2 12 2C15.2 2 17 2.9 17 4V14.5C17 15.9 15.9 17 14.5 17L16.5 19.5V20.5H14.5L12.9 18.2H11.1L9.5 20.5H7.5V19.5L9.5 17C8.1 17 7 15.9 7 14.5V4ZM9 6V11H15V6H9ZM9.5 13.5C8.9 13.5 8.5 13.9 8.5 14.5C8.5 15.1 8.9 15.5 9.5 15.5C10.1 15.5 10.5 15.1 10.5 14.5C10.5 13.9 10.1 13.5 9.5 13.5ZM14.5 13.5C13.9 13.5 13.5 13.9 13.5 14.5C13.5 15.1 13.9 15.5 14.5 15.5C15.1 15.5 15.5 15.1 15.5 14.5C15.5 13.9 15.1 13.5 14.5 13.5Z" />',
  // Upright car glyph
  car:
    '<path d="M5.5 11L7.1 6.2C7.4 5.5 8.1 5 8.9 5H15.1C15.9 5 16.6 5.5 16.9 6.2L18.5 11V17.5C18.5 18.1 18.1 18.5 17.5 18.5H16.5C15.9 18.5 15.5 18.1 15.5 17.5V16.5H8.5V17.5C8.5 18.1 8.1 18.5 7.5 18.5H6.5C5.9 18.5 5.5 18.1 5.5 17.5V11ZM8.3 7L7.3 10H16.7L15.7 7H8.3ZM7.8 12.2C7.1 12.2 6.6 12.7 6.6 13.4C6.6 14.1 7.1 14.6 7.8 14.6C8.5 14.6 9 14.1 9 13.4C9 12.7 8.5 12.2 7.8 12.2ZM16.2 12.2C15.5 12.2 15 12.7 15 13.4C15 14.1 15.5 14.6 16.2 14.6C16.9 14.6 17.4 14.1 17.4 13.4C17.4 12.7 16.9 12.2 16.2 12.2Z" />',
  // Upright bus glyph
  bus:
    '<path d="M6 4.5C6 3.1 8.2 2.5 12 2.5C15.8 2.5 18 3.1 18 4.5V15.5C18 16.4 17.4 17.2 16.5 17.4V19C16.5 19.6 16.1 20 15.5 20H14.5C13.9 20 13.5 19.6 13.5 19V17.5H10.5V19C10.5 19.6 10.1 20 9.5 20H8.5C7.9 20 7.5 19.6 7.5 19V17.4C6.6 17.2 6 16.4 6 15.5V4.5ZM8 6V11.5H16V6H8ZM8.8 13.5C8.1 13.5 7.6 14 7.6 14.7C7.6 15.4 8.1 15.9 8.8 15.9C9.5 15.9 10 15.4 10 14.7C10 14 9.5 13.5 8.8 13.5ZM15.2 13.5C14.5 13.5 14 14 14 14.7C14 15.4 14.5 15.9 15.2 15.9C15.9 15.9 16.4 15.4 16.4 14.7C16.4 14 15.9 13.5 15.2 13.5Z" />',
  // Upright walking figure glyph
  walk:
    '<circle cx="13" cy="4.5" r="2" /><path d="M12.5 7.5L9.5 9.8L8 14L9.8 14.6L11 11.4L12.6 10.4L11.2 16.2L8.4 20.5L10.2 21.5L12.9 17.1L15 19.5V21.5H17V18.5L14.3 15.2L15.1 11.5L17.6 13.5L18.8 11.9L15.5 9.1C14.6 8.3 13.5 7.5 12.5 7.5Z" />'
}

/**
 * Updates a DOM element with a deterministic, transition-free SVG vehicle indicator
 * oriented along the forward bearing (clockwise from North).
 */
export function renderVehicleMarkerElement(
  container: HTMLDivElement,
  mode: ActiveVehicleMode,
  bearing: number,
  theme: ThemeId,
  arcAltitudeRatio: number = 0,
  scale: number = 1
): void {
  const palette = THEME_CONFIGS[theme].vehicle
  const glyph = MODE_GLYPH_SVG[mode]
  const isDirectionalSilhouette = mode === 'plane' || mode === 'boat'
  const cruiseScale = mode === 'plane' ? 1 + 0.24 * Math.max(0, Math.min(1, arcAltitudeRatio)) : 1

  if (isDirectionalSilhouette) {
    const boxPx = Math.round(42 * scale)
    const svgPx = Math.round(36 * scale)
    const shadowBlur = Math.round(8 * scale)
    container.innerHTML = `
      <div style="width:${boxPx}px;height:${boxPx}px;display:flex;align-items:center;justify-content:center;transform:scale(${cruiseScale.toFixed(3)}) rotate(${bearing.toFixed(2)}deg);transform-origin:center;pointer-events:none;">
        <svg width="${svgPx}" height="${svgPx}" viewBox="0 0 24 24" style="filter:drop-shadow(0 0 ${shadowBlur}px ${palette.accent});overflow:visible;">
          <g fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="1.15" stroke-linejoin="round">
            ${glyph}
          </g>
        </svg>
      </div>
    `
    return
  }

  // Ground vehicles/walk keep icon upright inside a badge while rotating an outer directional pointer
  const outerPx = Math.round(44 * scale)
  const badgePx = Math.round(26 * scale)
  const iconPx = Math.round(16 * scale)
  const borderPx = Math.max(1.5, Math.round(2 * scale * 10) / 10)
  const shadowY = Math.round(2 * scale)
  const shadowBlur = Math.round(10 * scale)
  container.innerHTML = `
    <div style="position:relative;width:${outerPx}px;height:${outerPx}px;display:flex;align-items:center;justify-content:center;pointer-events:none;">
      <div style="position:absolute;inset:0;transform:rotate(${bearing.toFixed(2)}deg);transform-origin:center;">
        <svg width="${outerPx}" height="${outerPx}" viewBox="0 0 44 44">
          <polygon points="22,1 27,10 17,10" fill="${palette.accent}" stroke="${palette.stroke}" stroke-width="1" />
        </svg>
      </div>
      <div style="width:${badgePx}px;height:${badgePx}px;border-radius:9999px;background:${palette.badgeBg};border:${borderPx}px solid ${palette.accent};display:flex;align-items:center;justify-content:center;box-shadow:0 ${shadowY}px ${shadowBlur}px rgba(0,0,0,0.45);">
        <svg width="${iconPx}" height="${iconPx}" viewBox="0 0 24 24">
          <g fill="${palette.accent}">
            ${glyph}
          </g>
        </svg>
      </div>
    </div>
  `
}
