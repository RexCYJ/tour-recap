import type { TourRecapAPI } from '@shared/types/ipc'

declare global {
  interface Window {
    tourRecapAPI: TourRecapAPI
  }
}

export {}
