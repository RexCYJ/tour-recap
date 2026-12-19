import { BrowserWindow, app, ipcMain } from 'electron'
import { registerExportIpc } from './exportIpc'
import { registerGeocodeIpc } from './geocodeIpc'
import { registerPhotoIpc } from './photoIpc'
import { registerProjectIpc } from './projectIpc'
import { registerSettingsIpc } from './settingsIpc'

export function registerIpcHandlers(): void {
  ipcMain.handle('app:get-version', () => {
    return app.getVersion()
  })

  ipcMain.handle('app:set-title', (event, title: string) => {
    if (typeof title === 'string' && title.trim()) {
      BrowserWindow.fromWebContents(event.sender)?.setTitle(title)
    }
  })

  registerSettingsIpc()
  registerPhotoIpc()
  registerGeocodeIpc()
  registerProjectIpc()
  registerExportIpc()
}
