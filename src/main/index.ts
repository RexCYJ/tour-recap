import { app, BrowserWindow, protocol, session } from 'electron'
import { readFile, writeFile } from 'fs/promises'
import type { ExportConfig } from '@shared/types/export'
import type { TourProject } from '@shared/types/project'
import { MEDIA_PROTOCOL } from '@shared/utils/mediaUrl'
import { registerIpcHandlers } from './ipc'
import { cancelActiveExport, runExportJob } from './services/exportService'
import { getMediaCacheDir, registerMediaProtocol } from './services/mediaCache'
import { createMainWindow } from './windows/mainWindow'

protocol.registerSchemesAsPrivileged([
  {
    scheme: MEDIA_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
])

interface VerifyExportSpec {
  project: TourProject
  config: ExportConfig
  cancelAfterFrames?: number
}

let mainWindow: BrowserWindow | null = null

const verifyConfigPath = !app.isPackaged ? process.env['TOUR_RECAP_VERIFY_EXPORT_CONFIG'] : undefined
const verifyResultPath = !app.isPackaged ? process.env['TOUR_RECAP_VERIFY_EXPORT_RESULT'] : undefined

const gotSingleInstanceLock = verifyConfigPath ? true : app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (!mainWindow.isVisible()) {
        mainWindow.show()
      }
      if (mainWindow.isMinimized()) {
        mainWindow.restore()
      }
      mainWindow.focus()
    }
  })

  app.on('before-quit', () => {
    void cancelActiveExport()
  })

  app.whenReady().then(async () => {
    registerMediaProtocol(getMediaCacheDir())
    registerIpcHandlers()

    if (verifyConfigPath) {
      try {
        const raw = await readFile(verifyConfigPath, 'utf-8')
        const spec = JSON.parse(raw) as VerifyExportSpec
        const memStart = process.memoryUsage()
        let canceledTriggered = false

        const result = await runExportJob({
          project: spec.project,
          config: spec.config,
          parentSession: session.defaultSession,
          onFrameRendered: (completedFrames) => {
            if (
              !canceledTriggered &&
              typeof spec.cancelAfterFrames === 'number' &&
              completedFrames >= spec.cancelAfterFrames
            ) {
              canceledTriggered = true
              void cancelActiveExport()
            }
          }
        })

        const memEnd = process.memoryUsage()
        if (verifyResultPath) {
          await writeFile(
            verifyResultPath,
            JSON.stringify(
              {
                result,
                memory: {
                  startRssMb: Math.round((memStart.rss / 1024 / 1024) * 100) / 100,
                  endRssMb: Math.round((memEnd.rss / 1024 / 1024) * 100) / 100,
                  startHeapMb: Math.round((memStart.heapUsed / 1024 / 1024) * 100) / 100,
                  endHeapMb: Math.round((memEnd.heapUsed / 1024 / 1024) * 100) / 100
                }
              },
              null,
              2
            ),
            'utf-8'
          )
        }
        const ok =
          result.status === 'completed' ||
          (typeof spec.cancelAfterFrames === 'number' && result.status === 'canceled')
        app.exit(ok ? 0 : 1)
      } catch (err) {
        if (verifyResultPath) {
          await writeFile(
            verifyResultPath,
            JSON.stringify(
              {
                result: {
                  status: 'error',
                  error: err instanceof Error ? err.message : String(err)
                }
              },
              null,
              2
            ),
            'utf-8'
          ).catch(() => undefined)
        }
        app.exit(1)
      }
      return
    }

    mainWindow = createMainWindow()

    mainWindow.on('closed', () => {
      mainWindow = null
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (verifyConfigPath) return
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
