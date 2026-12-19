import React from 'react'
import retroPaperGrainUrl from '@assets/themes/textures/retro-paper-grain.png'
import { THEME_CONFIGS } from '@themes/themeConfigs'
import type { ThemeId } from '@shared/types/project'

interface ThemeAtmosphereOverlayProps {
  theme: ThemeId
}

/**
 * Full-frame deterministic atmosphere layer (paper grain, film noise, vignette)
 * rendered between the map canvas and foreground cards/HUD.
 */
export const ThemeAtmosphereOverlay: React.FC<ThemeAtmosphereOverlayProps> = ({ theme }) => {
  const config = THEME_CONFIGS[theme]

  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
      {config.atmosphere.grainOpacity > 0 && (
        <div
          style={{
            backgroundImage: `url(${retroPaperGrainUrl})`,
            backgroundRepeat: 'repeat',
            backgroundSize: '256px 256px',
            opacity: config.atmosphere.grainOpacity,
            mixBlendMode: 'multiply'
          }}
          className="absolute inset-0"
        />
      )}

      {config.atmosphere.vignetteGradient !== 'none' && (
        <div
          style={{ background: config.atmosphere.vignetteGradient }}
          className="absolute inset-0"
        />
      )}
    </div>
  )
}
