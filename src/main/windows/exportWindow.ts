import { app, BrowserWindow, screen, type Session } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'

function isAllowedExportNavigationUrl(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl)
    if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
      const devOrigin = new URL(process.env['ELECTRON_RENDERER_URL']).origin
      return parsed.origin === devOrigin
    }
    const allowedFileUrl = pathToFileURL(join(__dirname, '../renderer/index.html')).href
    return parsed.protocol === 'file:' && targetUrl.split('#')[0].split('?')[0] === allowedFileUrl
  } catch {
    return false
  }
}

export interface ExportWindowOptions {
  width: number
  height: number
  parentSession: Session
}

/**
 * Computes DPI-compensated logical BrowserWindow dimensions so the offscreen
 * compositor allocates a ~width x height physical backing store even on
 * Windows 125% / 150% / 175% displays (avoiding 6722x3780 oversampling at 4K).
 */
function computeWindowLogicalSize(
  width: number,
  height: number
): { winW: number; winH: number; scaleFactor: number } {
  const scaleFactor = Math.max(1, screen.getPrimaryDisplay().scaleFactor || 1)
  return {
    winW: Math.max(1, Math.ceil(width / scaleFactor)),
    winH: Math.max(1, Math.ceil(height / scaleFactor)),
    scaleFactor
  }
}

/**
 * Enforces exact logical pixel dimensions and deviceScaleFactor = 1 so Windows
 * 125% / 150% / 175% DPI scaling never distorts 1080p–4K offscreen frame captures.
 * Setting `scale: 1 / scaleFactor` compensates the DIP-sized backing store so the
 * full width x height layout maps 1:1 into ~width x height physical pixels.
 * Must be called only AFTER the page finishes loading (calling enableDeviceEmulation
 * before did-finish-load crashes Electron 35 on Windows).
 */
export function applyExportViewportEmulation(
  win: BrowserWindow,
  width: number,
  height: number
): void {
  if (win.isDestroyed()) return
  const { winW, winH, scaleFactor } = computeWindowLogicalSize(width, height)
  win.setContentSize(winW, winH)
  win.webContents.setFrameRate(240)
  win.webContents.enableDeviceEmulation({
    screenPosition: 'desktop',
    screenSize: { width, height },
    viewSize: { width, height },
    viewPosition: { x: 0, y: 0 },
    scale: 1 / scaleFactor,
    deviceScaleFactor: 1
  })
}

export function createExportWindow(options: ExportWindowOptions): BrowserWindow {
  const { width, height, parentSession } = options
  const { winW, winH } = computeWindowLogicalSize(width, height)

  const win = new BrowserWindow({
    width: winW,
    height: winH,
    show: false,
    frame: false,
    enableLargerThanScreen: true,
    useContentSize: true,
    paintWhenInitiallyHidden: true,
    backgroundColor: '#050814',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      offscreen: true,
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      session: parentSession
    }
  })

  win.webContents.setFrameRate(240)

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedExportNavigationUrl(targetUrl)) {
      event.preventDefault()
    }
  })

  // Keep offscreen compositor ticking so requestAnimationFrame fires reliably
  win.webContents.on('paint', () => undefined)

  win.webContents.on('did-finish-load', () => {
    applyExportViewportEmulation(win, width, height)
  })

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    const baseUrl = process.env['ELECTRON_RENDERER_URL'].replace(/\/+$/, '')
    void win.loadURL(`${baseUrl}#/export-canvas`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), {
      hash: '/export-canvas'
    })
  }

  return win
}
