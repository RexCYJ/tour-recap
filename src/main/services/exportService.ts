import { ipcMain, type BrowserWindow, type IpcMainEvent, type Session } from 'electron'
import { mkdir, stat, unlink } from 'fs/promises'
import { dirname } from 'path'
import { RESOLUTION_MATRIX } from '@shared/constants/resolutions'
import { buildTimelineSchedule } from '@shared/engine'
import type {
  ExportConfig,
  ExportInitPayload,
  ExportProgress,
  ExportResult,
  ExportSeekAckPayload,
  ExportSeekFramePayload,
  VideoEncoderId
} from '@shared/types/export'
import type { TourProject } from '@shared/types/project'
import { applyExportViewportEmulation, createExportWindow } from '../windows/exportWindow'
import { ExportMetricsTracker } from './exportMetrics'
import {
  FfmpegPipeSession,
  extractExactBgraFrame,
  probeEncoderAtResolution
} from './ffmpegService'

const LOAD_TIMEOUT_MS = 20_000
const CANVAS_READY_TIMEOUT_MS = 30_000
const FRAME_READY_TIMEOUT_MS = 15_000

interface ActiveExportHandle {
  canceled: boolean
  abortWaiters: Set<() => void>
  ffmpegSession: FfmpegPipeSession | null
  exportWin: BrowserWindow | null
}

let activeExport: ActiveExportHandle | null = null

function notifyAbort(handle: ActiveExportHandle): void {
  for (const waiter of handle.abortWaiters) {
    waiter()
  }
  handle.abortWaiters.clear()
}

async function unlinkWithRetry(filePath: string, retries = 5, delayMs = 100): Promise<void> {
  for (let i = 0; i < retries; i++) {
    try {
      await unlink(filePath)
      return
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code === 'ENOENT') return
      if (i === retries - 1) return
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }
}

export async function cancelActiveExport(): Promise<void> {
  const handle = activeExport
  if (!handle) return
  handle.canceled = true
  notifyAbort(handle)

  if (handle.ffmpegSession) {
    await handle.ffmpegSession.abort().catch(() => undefined)
  }
  if (handle.exportWin && !handle.exportWin.isDestroyed()) {
    handle.exportWin.destroy()
  }
}

export interface RunExportJobParams {
  project: TourProject
  config: ExportConfig
  parentSession: Session
  onProgress?: (progress: ExportProgress) => void
  onFrameRendered?: (frameIndex: number, totalFrames: number) => void
}

function waitForDidFinishLoad(
  win: BrowserWindow,
  handle: ActiveExportHandle,
  timeoutMs: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false
    const cleanup = (): void => {
      clearTimeout(timer)
      win.webContents.removeListener('did-finish-load', onLoaded)
      win.webContents.removeListener('did-fail-load', onFailed)
      handle.abortWaiters.delete(onAbort)
    }
    const onLoaded = (): void => {
      if (settled) return
      settled = true
      cleanup()
      resolve()
    }
    const onFailed = (_ev: Electron.Event, code: number, desc: string): void => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error(`離屏匯出視窗載入失敗 (${code})：${desc}`))
    }
    const onAbort = (): void => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error('匯出已取消'))
    }
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error('離屏匯出視窗載入逾時'))
    }, timeoutMs)

    if (handle.canceled) {
      onAbort()
      return
    }

    win.webContents.once('did-finish-load', onLoaded)
    win.webContents.once('did-fail-load', onFailed)
    handle.abortWaiters.add(onAbort)
  })
}

export async function runExportJob(params: RunExportJobParams): Promise<ExportResult> {
  if (activeExport) {
    return {
      status: 'error',
      error: '目前已有正在進行的影片匯出工作'
    }
  }

  const { project, config, parentSession, onProgress, onFrameRendered } = params
  if (project.nodes.length === 0) {
    return {
      status: 'error',
      error: '時間軸尚無地點節點，無法匯出影片'
    }
  }

  const spec = RESOLUTION_MATRIX[config.resolution]?.[config.aspectKey]
  if (!spec) {
    return {
      status: 'error',
      error: `不支援的解析度設定：${config.resolution} ${config.aspectKey}`
    }
  }

  const { width, height } = spec
  if (width <= 0 || height <= 0 || width % 2 !== 0 || height % 2 !== 0) {
    return {
      status: 'error',
      error: `輸出解析度必須為正偶數：${width}x${height}`
    }
  }

  const schedule = buildTimelineSchedule(project)
  const totalFrames = Math.max(1, Math.ceil(schedule.totalDurationSec * config.fps))
  const startMs = Date.now()

  const handle: ActiveExportHandle = {
    canceled: false,
    abortWaiters: new Set(),
    ffmpegSession: null,
    exportWin: null
  }
  activeExport = handle

  let exportWin: BrowserWindow | null = null
  let ffmpegSession: FfmpegPipeSession | null = null
  let outputCreated = false
  let completed = false
  let encoderUsed: VideoEncoderId = config.encoder
  let fellBackToSoftware = false

  let pendingCanvasReady: {
    resolve: () => void
    reject: (err: Error) => void
  } | null = null
  let pendingFrameAck: {
    frameIndex: number
    resolve: (ack: ExportSeekAckPayload) => void
    reject: (err: Error) => void
  } | null = null
  let senderWebContentsId = -1

  const onCanvasReadyIpc = (
    event: IpcMainEvent,
    payload: { ok: boolean; error?: string }
  ): void => {
    if (event.sender.id !== senderWebContentsId || !pendingCanvasReady) return
    const current = pendingCanvasReady
    pendingCanvasReady = null
    if (payload?.ok) {
      current.resolve()
    } else {
      current.reject(new Error(payload?.error || '離屏畫布初始化失敗'))
    }
  }

  const onFrameReadyIpc = (event: IpcMainEvent, payload: ExportSeekAckPayload): void => {
    if (event.sender.id !== senderWebContentsId || !pendingFrameAck) return
    if (payload?.frameIndex !== pendingFrameAck.frameIndex) return
    const current = pendingFrameAck
    pendingFrameAck = null
    if (payload.ok) {
      current.resolve(payload)
    } else {
      current.reject(new Error(payload.error || `第 ${payload.frameIndex + 1} 幀渲染失敗`))
    }
  }

  const safeEmitProgress = (progress: ExportProgress): void => {
    if (onProgress) {
      try {
        onProgress(progress)
      } catch {
        // Ignore listener errors during teardown
      }
    }
  }

  try {
    safeEmitProgress({
      frameIndex: 0,
      totalFrames,
      fpsAvg: 0,
      etaSec: 0,
      phase: 'preparing'
    })

    if (config.encoder !== 'libx264') {
      const supported = await probeEncoderAtResolution(
        config.encoder,
        width,
        height,
        config.fps
      )
      if (!supported) {
        encoderUsed = 'libx264'
        fellBackToSoftware = true
      }
    }

    if (handle.canceled) {
      return { status: 'canceled' }
    }

    await mkdir(dirname(config.outputPath), { recursive: true })

    exportWin = createExportWindow({ width, height, parentSession })
    handle.exportWin = exportWin
    senderWebContentsId = exportWin.webContents.id

    ipcMain.on('export:canvas-ready', onCanvasReadyIpc)
    ipcMain.on('export:frame-ready', onFrameReadyIpc)

    await waitForDidFinishLoad(exportWin, handle, LOAD_TIMEOUT_MS)
    if (handle.canceled) {
      return { status: 'canceled' }
    }

    applyExportViewportEmulation(exportWin, width, height)

    const canvasReadyPromise = new Promise<void>((resolve, reject) => {
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        pendingCanvasReady = null
        handle.abortWaiters.delete(onAbort)
        reject(new Error('離屏畫布初始化逾時（請確認網路連線與地圖圖磚來源）'))
      }, CANVAS_READY_TIMEOUT_MS)

      const onAbort = (): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        pendingCanvasReady = null
        reject(new Error('匯出已取消'))
      }

      handle.abortWaiters.add(onAbort)
      pendingCanvasReady = {
        resolve: () => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          handle.abortWaiters.delete(onAbort)
          resolve()
        },
        reject: (err) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          handle.abortWaiters.delete(onAbort)
          reject(err)
        }
      }
    })

    const initPayload: ExportInitPayload = {
      project,
      width,
      height,
      fps: config.fps,
      totalFrames
    }
    exportWin.webContents.send('export:canvas-init', initPayload)
    await canvasReadyPromise

    if (handle.canceled) {
      return { status: 'canceled' }
    }

    const quality = config.quality ?? 'balanced'
    ffmpegSession = new FfmpegPipeSession({
      width,
      height,
      fps: config.fps,
      encoder: encoderUsed,
      quality,
      outputPath: config.outputPath
    })
    handle.ffmpegSession = ffmpegSession
    outputCreated = true

    const metrics = new ExportMetricsTracker(totalFrames, 30, Date.now())

    const requestSeekFrame = (frameIndex: number): Promise<ExportSeekAckPayload> =>
      new Promise<ExportSeekAckPayload>((resolve, reject) => {
        let settled = false
        const timer = setTimeout(() => {
          if (settled) return
          settled = true
          pendingFrameAck = null
          handle.abortWaiters.delete(onAbort)
          reject(new Error(`第 ${frameIndex + 1} 幀等待離屏渲染回覆逾時`))
        }, FRAME_READY_TIMEOUT_MS)

        const onAbort = (): void => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          pendingFrameAck = null
          reject(new Error('匯出已取消'))
        }

        if (handle.canceled) {
          onAbort()
          return
        }

        handle.abortWaiters.add(onAbort)
        pendingFrameAck = {
          frameIndex,
          resolve: (ack) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            handle.abortWaiters.delete(onAbort)
            resolve(ack)
          },
          reject: (err) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            handle.abortWaiters.delete(onAbort)
            reject(err)
          }
        }

        const seekPayload: ExportSeekFramePayload = {
          frameIndex,
          timeSec: frameIndex / config.fps
        }
        exportWin!.webContents.send('export:seek-frame', seekPayload)
      })

    // 1-frame capture/encode overlap: renderer draws frame k+1 while main crops & pipes frame k
    let nextAckPromise: Promise<ExportSeekAckPayload> | null = requestSeekFrame(0)

    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      if (handle.canceled) {
        nextAckPromise?.catch(() => undefined)
        return { status: 'canceled' }
      }
      if (!exportWin || exportWin.isDestroyed()) {
        nextAckPromise?.catch(() => undefined)
        throw new Error('離屏渲染視窗已意外關閉')
      }

      await nextAckPromise
      nextAckPromise = null

      if (handle.canceled) {
        return { status: 'canceled' }
      }

      const image = await exportWin.webContents.capturePage()

      if (handle.canceled) {
        return { status: 'canceled' }
      }

      if (frameIndex + 1 < totalFrames && !exportWin.isDestroyed()) {
        nextAckPromise = requestSeekFrame(frameIndex + 1)
        // Guard against unhandled rejection if loop aborts before awaiting nextAckPromise
        nextAckPromise.catch(() => undefined)
      }

      const rawBgra = extractExactBgraFrame(image, width, height)
      await ffmpegSession.writeFrame(rawBgra)

      const snap = metrics.recordFrame()
      safeEmitProgress({
        frameIndex: snap.completedFrames,
        totalFrames,
        fpsAvg: snap.fpsAvg,
        etaSec: snap.etaSec,
        phase: 'rendering'
      })

      onFrameRendered?.(snap.completedFrames, totalFrames)
    }

    if (handle.canceled) {
      return { status: 'canceled' }
    }

    safeEmitProgress({
      frameIndex: totalFrames,
      totalFrames,
      fpsAvg: 0,
      etaSec: 0,
      phase: 'finalizing'
    })

    await ffmpegSession.finish()
    completed = true

    let fileSizeBytes: number | undefined
    try {
      const info = await stat(config.outputPath)
      fileSizeBytes = info.size
    } catch {
      fileSizeBytes = undefined
    }

    return {
      status: 'completed',
      outputPath: config.outputPath,
      encoderUsed,
      fellBackToSoftware,
      totalFrames,
      width,
      height,
      fps: config.fps,
      durationMs: Date.now() - startMs,
      fileSizeBytes
    }
  } catch (err) {
    if (handle.canceled) {
      return { status: 'canceled' }
    }
    return {
      status: 'error',
      error: err instanceof Error ? err.message : String(err)
    }
  } finally {
    ipcMain.removeListener('export:canvas-ready', onCanvasReadyIpc)
    ipcMain.removeListener('export:frame-ready', onFrameReadyIpc)
    pendingCanvasReady = null
    pendingFrameAck = null
    handle.abortWaiters.clear()

    if (!completed && ffmpegSession) {
      await ffmpegSession.abort().catch(() => undefined)
    }

    if (exportWin && !exportWin.isDestroyed()) {
      exportWin.destroy()
    }

    if (!completed && outputCreated) {
      await unlinkWithRetry(config.outputPath)
    }

    if (activeExport === handle) {
      activeExport = null
    }
  }
}
