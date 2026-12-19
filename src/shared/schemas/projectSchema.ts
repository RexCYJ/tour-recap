import { z } from 'zod'
import { DEFAULT_CANVAS_SETTINGS, DEFAULT_MAP_SETTINGS } from '../constants/defaults'
import { isSafeMapStyleUrl } from '../utils/security'

export const GeoPointSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180)
})

export const PhotoItemSchema = z.object({
  id: z.string().min(1),
  sourcePath: z.string().min(1),
  fileName: z.string().min(1),
  capturedAt: z.string().min(1),
  timeSource: z.enum(['exif', 'mtime', 'manual']),
  gps: GeoPointSchema.nullable(),
  gpsSource: z.enum(['exif', 'manual', 'none']),
  width: z.number().finite().nonnegative(),
  height: z.number().finite().nonnegative(),
  thumbKey: z.string(),
  previewKey: z.string(),
  hidden: z.boolean().default(false),
  missing: z.boolean().optional()
})

export const TimelineNodeSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['photo-cluster', 'waypoint']),
  timestamp: z.string().min(1),
  coordinate: GeoPointSchema,
  placeName: z.string(),
  country: z.string().optional(),
  city: z.string().optional(),
  isCustomPlaceName: z.boolean().default(false),
  photoIds: z.array(z.string()),
  dwellDurationSec: z.number().finite().positive(),
  clusterRadiusMeters: z.number().finite().nonnegative().default(0)
})

export const RouteSegmentSchema = z.object({
  id: z.string().min(1),
  fromNodeId: z.string().min(1),
  toNodeId: z.string().min(1),
  transportMode: z.enum(['plane', 'train', 'car', 'bus', 'walk', 'boat', 'none']),
  durationSec: z.number().finite().positive(),
  speedMultiplier: z.number().finite().positive().default(1.0)
})

export const CanvasSettingsSchema = z.object({
  aspectRatio: z.enum(['16:9', '4:3', '1:1']).default(DEFAULT_CANVAS_SETTINGS.aspectRatio),
  orientation: z.enum(['landscape', 'portrait']).default(DEFAULT_CANVAS_SETTINGS.orientation),
  projection: z.enum(['globe', 'mercator']).default(DEFAULT_CANVAS_SETTINGS.projection),
  theme: z
    .enum(['original', 'tech', 'diary', 'retro', 'rococo'])
    .default(DEFAULT_CANVAS_SETTINGS.theme),
  globalSpeedMultiplier: z
    .number()
    .finite()
    .min(0.25)
    .max(4.0)
    .default(DEFAULT_CANVAS_SETTINGS.globalSpeedMultiplier),
  showHud: z.boolean().default(DEFAULT_CANVAS_SETTINGS.showHud),
  showAttribution: z.boolean().default(DEFAULT_CANVAS_SETTINGS.showAttribution),
  photoCardSize: z.enum(['S', 'M', 'L']).default(DEFAULT_CANVAS_SETTINGS.photoCardSize),
  photoCardPosition: z
    .enum([
      'top-left',
      'top-center',
      'top-right',
      'middle-left',
      'center',
      'middle-right',
      'bottom-left',
      'bottom-center',
      'bottom-right',
      'quarter-1',
      'quarter-2',
      'quarter-3'
    ])
    .default(DEFAULT_CANVAS_SETTINGS.photoCardPosition),
  fontSize: z.enum(['S', 'M', 'L']).default(DEFAULT_CANVAS_SETTINGS.fontSize)
})

export const MapSettingsSchema = z.object({
  styleUrl: z
    .string()
    .min(1)
    .refine(isSafeMapStyleUrl, {
      message: '地圖樣式網址須為有效的 https:// 或本機 http://localhost URL'
    })
    .default(DEFAULT_MAP_SETTINGS.styleUrl),
  clusteringRadiusMeters: z
    .number()
    .finite()
    .positive()
    .default(DEFAULT_MAP_SETTINGS.clusteringRadiusMeters),
  clusteringMaxGapMinutes: z
    .number()
    .finite()
    .positive()
    .default(DEFAULT_MAP_SETTINGS.clusteringMaxGapMinutes)
})

export const TourProjectSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  photos: z.record(z.string(), PhotoItemSchema),
  nodes: z.array(TimelineNodeSchema),
  segments: z.array(RouteSegmentSchema),
  canvas: CanvasSettingsSchema.default(DEFAULT_CANVAS_SETTINGS),
  map: MapSettingsSchema.default(DEFAULT_MAP_SETTINGS)
})

export function parseTourProjectJson(rawJson: string): {
  ok: true
  project: z.infer<typeof TourProjectSchema>
} | {
  ok: false
  error: string
} {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    return { ok: false, error: '專案檔案格式錯誤（非有效的 JSON 內容）。' }
  }

  if (
    parsed &&
    typeof parsed === 'object' &&
    'schemaVersion' in parsed &&
    (parsed as { schemaVersion: unknown }).schemaVersion !== 1
  ) {
    return { ok: false, error: '不支援的專案版本，僅支援 schemaVersion: 1。' }
  }

  const result = TourProjectSchema.safeParse(parsed)
  if (!result.success) {
    const firstIssue = result.error.issues[0]
    const pathLabel = firstIssue?.path.length ? firstIssue.path.join('.') : 'root'
    return {
      ok: false,
      error: `專案檔案內容驗證失敗（${pathLabel}）：${firstIssue?.message ?? '欄位不符規格'}`
    }
  }

  return { ok: true, project: result.data }
}
