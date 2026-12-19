import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { basename, extname, resolve } from 'path'
import { RESOLUTION_MATRIX } from '@shared/constants/resolutions'
import type {
  ExportConfig,
  ExportQualityPreset,
  VideoEncoderId
} from '@shared/types/export'
import type { TourProject } from '@shared/types/project'
import { isSafeFfmpegOutputPath, isSafeLocalFilePath } from '@shared/utils/security'
import { cancelActiveExport, runExportJob } from '../services/exportService'
import { detectAvailableEncoders } from '../services/ffmpegService'

const ALLOWED_ENCODERS = new Set<VideoEncoderId>([
  'libx264',
  'h264_nvenc',
  'h264_qsv',
  'h264_amf'
])
const ALLOWED_QUALITIES = new Set<ExportQualityPreset>(['compact', 'balanced', 'high'])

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
      if (!payload?.project || !payload?.config) {
        return { status: 'error' as const, error: '匯出參數無效' }
      }
      const { config } = payload
      if (!RESOLUTION_MATRIX[config.resolution]?.[config.aspectKey]) {
        return { status: 'error' as const, error: '不支援的輸出解析度或畫面比例' }
      }
      if (config.fps !== 30 && config.fps !== 60) {
        return { status: 'error' as const, error: '不支援的影格率設定' }
      }
      if (!ALLOWED_ENCODERS.has(config.encoder)) {
        return { status: 'error' as const, error: '不支援的視訊編碼器' }
      }
      if (config.quality !== undefined && !ALLOWED_QUALITIES.has(config.quality)) {
        return { status: 'error' as const, error: '不支援的畫質預設值' }
      }
      if (!isSafeFfmpegOutputPath(config.outputPath)) {
        return { status: 'error' as const, error: '輸出檔案路徑不安全或格式無效' }
      }

      const resolvedOutputPath = resolve(ensureMp4Extension(config.outputPath.trim()))
      const sender = event.sender
      return runExportJob({
        project: payload.project,
        config: {
          ...config,
          outputPath: resolvedOutputPath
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
    if (typeof filePath === 'string' && isSafeLocalFilePath(filePath)) {
      shell.showItemInFolder(resolve(filePath.trim()))
    }
  })
}
