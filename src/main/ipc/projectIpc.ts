import { BrowserWindow, dialog, ipcMain } from 'electron'
import { basename } from 'path'
import type { PhotoItem, TourProject } from '@shared/types/project'
import { isSafeLocalFilePath } from '@shared/utils/security'
import { getMediaCacheDir } from '../services/mediaCache'
import {
  ensureProjectExtension,
  loadProjectFromFile,
  relinkMissingPhotosInFolder,
  relinkSinglePhotoFile,
  saveProjectToFile
} from '../services/projectFileService'

export function registerProjectIpc(): void {
  ipcMain.handle(
    'project:save',
    async (
      event,
      payload: { project: TourProject; filePath?: string | null; saveAs?: boolean }
    ) => {
      const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
      let targetPath = !payload.saveAs && payload.filePath ? payload.filePath : null

      if (!targetPath) {
        const defaultName = ensureProjectExtension(
          (payload.project.name || 'tour-recap-project').replace(/[<>:"/\\|?*]/g, '_')
        )
        const options: Electron.SaveDialogOptions = {
          title: '儲存旅遊專案 (.tourrecap)',
          defaultPath: basename(defaultName),
          filters: [{ name: 'Tour Recap 專案檔', extensions: ['tourrecap'] }]
        }
        const res = win
          ? await dialog.showSaveDialog(win, options)
          : await dialog.showSaveDialog(options)
        if (res.canceled || !res.filePath) {
          return { canceled: true as const }
        }
        targetPath = res.filePath
      }

      if (!isSafeLocalFilePath(targetPath)) {
        throw new Error('不支援儲存至 UNC 網路路徑或無效的專案路徑。')
      }

      const saved = await saveProjectToFile(targetPath, payload.project)
      return {
        canceled: false as const,
        filePath: saved.filePath,
        savedAt: saved.savedAt
      }
    }
  )

  ipcMain.handle('project:open', async (event, filePath?: string | null) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
    let targetPath = typeof filePath === 'string' && filePath.trim() ? filePath.trim() : null

    if (!targetPath) {
      const options: Electron.OpenDialogOptions = {
        title: '開啟旅遊專案 (.tourrecap)',
        properties: ['openFile'],
        filters: [{ name: 'Tour Recap 專案檔', extensions: ['tourrecap'] }]
      }
      const res = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      if (res.canceled || res.filePaths.length === 0) {
        return { canceled: true as const }
      }
      targetPath = res.filePaths[0]
    }

    if (!isSafeLocalFilePath(targetPath)) {
      throw new Error('不支援開啟 UNC 網路路徑或無效的專案路徑。')
    }

    const loaded = await loadProjectFromFile(targetPath, getMediaCacheDir())
    return {
      canceled: false as const,
      ...loaded
    }
  })

  ipcMain.handle(
    'project:relink-folder',
    async (
      event,
      payload: { photos: Record<string, PhotoItem>; missingPhotoIds: string[] }
    ) => {
      const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const options: Electron.OpenDialogOptions = {
        title: '選擇包含遺失原圖的資料夾（將遞迴搜尋並批次修復）',
        properties: ['openDirectory']
      }
      const res = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      if (res.canceled || res.filePaths.length === 0) {
        return { canceled: true as const }
      }

      const result = await relinkMissingPhotosInFolder(
        payload.photos,
        payload.missingPhotoIds,
        res.filePaths[0],
        getMediaCacheDir()
      )
      return {
        canceled: false as const,
        folderPath: res.filePaths[0],
        ...result
      }
    }
  )

  ipcMain.handle('project:relink-file', async (event, payload: { photo: PhotoItem }) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: `重新指定相片：${payload.photo.fileName}`,
      properties: ['openFile'],
      filters: [
        {
          name: '支援的相片格式',
          extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']
        }
      ]
    }
    const res = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true as const }
    }

    const updatedPhoto = await relinkSinglePhotoFile(
      payload.photo,
      res.filePaths[0],
      getMediaCacheDir()
    )
    return {
      canceled: false as const,
      updatedPhoto
    }
  })
}
