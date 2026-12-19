import { BrowserWindow, dialog, ipcMain } from 'electron'
import { isSafeLocalFilePath } from '@shared/utils/security'
import { getMediaCacheDir } from '../services/mediaCache'
import { importPhotoPaths } from '../services/photoImportService'

export function registerPhotoIpc(): void {
  ipcMain.handle('photos:pick-files', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: '選擇旅遊相片',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: '支援的相片格式',
          extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']
        }
      ]
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('photos:pick-folder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: '選擇旅遊相片資料夾',
      properties: ['openDirectory', 'multiSelections']
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('photos:import-paths', async (event, paths: string[]) => {
    const validPaths = Array.isArray(paths)
      ? paths.filter((p): p is string => typeof p === 'string' && isSafeLocalFilePath(p))
      : []

    return importPhotoPaths(validPaths, getMediaCacheDir(), (progress) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('photos:import-progress', progress)
      }
    })
  })
}
