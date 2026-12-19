import type { TransportMode } from '../types/project'

export interface TransportModeMeta {
  id: TransportMode
  label: string
  defaultDurationSec: number
  isAirborne: boolean
}

export const TRANSPORT_MODES: Record<TransportMode, TransportModeMeta> = {
  plane: { id: 'plane', label: '飛機', defaultDurationSec: 3.5, isAirborne: true },
  train: { id: 'train', label: '火車/高鐵', defaultDurationSec: 2.8, isAirborne: false },
  car: { id: 'car', label: '汽車', defaultDurationSec: 2.5, isAirborne: false },
  bus: { id: 'bus', label: '巴士', defaultDurationSec: 2.6, isAirborne: false },
  walk: { id: 'walk', label: '步行', defaultDurationSec: 2.0, isAirborne: false },
  boat: { id: 'boat', label: '船隻', defaultDurationSec: 3.0, isAirborne: false },
  none: { id: 'none', label: '無圖示', defaultDurationSec: 2.2, isAirborne: false }
}

export const TRANSPORT_MODE_LIST: TransportModeMeta[] = Object.values(TRANSPORT_MODES)
