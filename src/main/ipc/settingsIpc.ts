import { app, ipcMain } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { DEFAULT_APP_SETTINGS } from '@shared/constants/defaults'
import type { AppSettings } from '@shared/types/project'
import { isSafeMapStyleUrl } from '@shared/utils/security'

function getSettingsFilePath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

async function readSettings(): Promise<AppSettings> {
  const filePath = getSettingsFilePath()
  try {
    const raw = await readFile(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    return {
      defaultMapStyleUrl:
        typeof parsed.defaultMapStyleUrl === 'string' && isSafeMapStyleUrl(parsed.defaultMapStyleUrl)
          ? parsed.defaultMapStyleUrl.trim()
          : DEFAULT_APP_SETTINGS.defaultMapStyleUrl,
      defaultClusteringRadiusMeters:
        typeof parsed.defaultClusteringRadiusMeters === 'number' &&
        parsed.defaultClusteringRadiusMeters > 0
          ? parsed.defaultClusteringRadiusMeters
          : DEFAULT_APP_SETTINGS.defaultClusteringRadiusMeters,
      defaultClusteringMaxGapMinutes:
        typeof parsed.defaultClusteringMaxGapMinutes === 'number' &&
        parsed.defaultClusteringMaxGapMinutes > 0
          ? parsed.defaultClusteringMaxGapMinutes
          : DEFAULT_APP_SETTINGS.defaultClusteringMaxGapMinutes
    }
  } catch {
    return { ...DEFAULT_APP_SETTINGS }
  }
}

async function writeSettingsAtomic(settings: AppSettings): Promise<void> {
  const filePath = getSettingsFilePath()
  await mkdir(dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.${Date.now()}.tmp`
  await writeFile(tempPath, JSON.stringify(settings, null, 2), 'utf-8')
  await rename(tempPath, filePath)
}

export function registerSettingsIpc(): void {
  ipcMain.handle('settings:get', async () => {
    return readSettings()
  })

  ipcMain.handle('settings:set', async (_event, patch: Partial<AppSettings>) => {
    const current = await readSettings()
    if (
      typeof patch.defaultMapStyleUrl === 'string' &&
      patch.defaultMapStyleUrl.trim() &&
      !isSafeMapStyleUrl(patch.defaultMapStyleUrl)
    ) {
      throw new Error('地圖樣式網址必須為有效的 https://（或本機 http://localhost）URL')
    }
    const next: AppSettings = {
      defaultMapStyleUrl:
        typeof patch.defaultMapStyleUrl === 'string' && patch.defaultMapStyleUrl.trim()
          ? patch.defaultMapStyleUrl.trim()
          : current.defaultMapStyleUrl,
      defaultClusteringRadiusMeters:
        typeof patch.defaultClusteringRadiusMeters === 'number' &&
        patch.defaultClusteringRadiusMeters > 0
          ? patch.defaultClusteringRadiusMeters
          : current.defaultClusteringRadiusMeters,
      defaultClusteringMaxGapMinutes:
        typeof patch.defaultClusteringMaxGapMinutes === 'number' &&
        patch.defaultClusteringMaxGapMinutes > 0
          ? patch.defaultClusteringMaxGapMinutes
          : current.defaultClusteringMaxGapMinutes
    }
    await writeSettingsAtomic(next)
    return next
  })
}
