import { app, ipcMain } from 'electron'
import { join } from 'path'
import { NominatimService } from '../services/nominatimService'

let serviceInstance: NominatimService | null = null

function getNominatimService(): NominatimService {
  if (!serviceInstance) {
    serviceInstance = new NominatimService({
      cacheFilePath: join(app.getPath('userData'), 'nominatim-cache.json')
    })
  }
  return serviceInstance
}

export function registerGeocodeIpc(): void {
  ipcMain.handle('geocode:reverse', async (_event, lat: number, lng: number) => {
    return getNominatimService().reverseGeocode(lat, lng)
  })

  ipcMain.handle('geocode:search', async (_event, query: string) => {
    if (typeof query !== 'string') return []
    return getNominatimService().searchPlaces(query)
  })
}
