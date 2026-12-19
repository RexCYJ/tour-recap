import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { basename, extname } from 'path'
import type { ExportConfig } from '@shared/types/export'
import type { TourProject } from '@shared/types/project'
import { cancelActiveExport, runExportJob } from '../services/exportService'
import { detectAvailableEncoders } from '../services/ffmpegService'

function ensureMp4Extension(filePath: string): string {
  return extname(filePath).toLowerCase() === '.mp4' ? filePath : `${filePath}.mp4`
}

export function registerExportIpc(): void {
  ipcMain.handle(
    'export:pick-output-path',
    async (event, payload: { defaultFileName: string }) => {
      const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const sanitized = (payload?.defaultFileName || 'tour-recap-export').replace(
        /[<>:"/\\|?*]/g,
        '_'
      )
      const options: Electron.SaveDialogOptions = {
        title: '選擇影片輸出位置 (.mp4)',
        defaultPath: ensureMp4Extension(basename(sanitized)),
        filters: [{ name: 'MP4 影片檔', extensions: ['mp4'] }]
      }
      const res = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)

      if (res.canceled || !res.filePath) {
        return { canceled: true as const }
      }
      return {
        canceled: false as const,
        filePath: ensureMp4Extension(res.filePath)
      }
    }
  )

  ipcMain.handle('export:detect-encoders', async () => {
    return detectAvailableEncoders()
  })

  ipcMain.handle(
    'export:start',
    async (event, payload: { project: TourProject; config: ExportConfig }) => {
      const sender = event.sender
      return runExportJob({
        project: payload.project,
        config: {
          ...payload.config,
          outputPath: ensureMp4Extension(payload.config.outputPath)
        },
        parentSession: sender.session,
        onProgress: (progress) => {
          if (!sender.isDestroyed()) {
            sender.send('export:progress', progress)
          }
        }
      })
    }
  )

  ipcMain.handle('export:cancel', async () => {
    await cancelActiveExport()
  })

  ipcMain.handle('export:reveal-in-folder', async (_event, filePath: string) => {
    if (typeof filePath === 'string' && filePath.trim()) {
      shell.showItemInFolder(filePath)
    }
  })
}
