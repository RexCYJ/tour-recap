import { randomUUID } from 'crypto'
import exifr from 'exifr'
import { access, mkdir, readdir, readFile, stat } from 'fs/promises'
import heicDecode from 'heic-decode'
import { basename, extname, join, resolve } from 'path'
import sharp, { type Sharp } from 'sharp'
import type { PhotoItem } from '@shared/types/project'
import type { PhotoImportProgress, PhotoImportResult } from '@shared/types/ipc'
import { isSafeLocalFilePath } from '@shared/utils/security'
import { buildMediaCacheKeys } from './mediaCache'

const MAX_WALK_DEPTH = 16
const MAX_PHOTO_FILE_BYTES = 150 * 1024 * 1024

export const SUPPORTED_IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.heic',
  '.heif'
])

const IGNORED_DIRS = new Set(['node_modules', '.git'])

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

export async function collectImageFiles(inputPaths: string[]): Promise<string[]> {
  const found = new Set<string>()

  async function walk(targetPath: string, depth: number): Promise<void> {
    if (depth > MAX_WALK_DEPTH || !isSafeLocalFilePath(targetPath)) {
      return
    }
    const absPath = resolve(targetPath)
    let info
    try {
      info = await stat(absPath)
    } catch {
      return
    }

    if (info.isDirectory()) {
      let entries
      try {
        entries = await readdir(absPath, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (IGNORED_DIRS.has(entry.name) || entry.isSymbolicLink()) continue
        await walk(join(absPath, entry.name), depth + 1)
      }
      return
    }

    if (info.isFile()) {
      const ext = extname(absPath).toLowerCase()
      if (SUPPORTED_IMAGE_EXTENSIONS.has(ext)) {
        found.add(absPath)
      }
    }
  }

  for (const p of inputPaths) {
    if (isSafeLocalFilePath(p)) {
      await walk(p, 0)
    }
  }

  return Array.from(found).sort((a, b) => a.localeCompare(b))
}

export function isHeicBuffer(filePath: string, buffer: Buffer): boolean {
  const ext = extname(filePath).toLowerCase()
  if (ext === '.heic' || ext === '.heif') {
    return true
  }
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii').toLowerCase()
    return ['heic', 'heix', 'mif1', 'msf1', 'hevc', 'hevx'].includes(brand)
  }
  return false
}

function parseExifDate(value: unknown): string | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString()
  }
  if (typeof value === 'string' && value.trim()) {
    const normalized = value.trim().replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3')
    const parsed = new Date(normalized)
    if (Number.isFinite(parsed.getTime())) {
      return parsed.toISOString()
    }
  }
  return null
}

function extractGps(exif: Record<string, unknown> | null | undefined): PhotoItem['gps'] {
  if (!exif) return null
  const lat = exif.latitude
  const lng = exif.longitude
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return null
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null
  }
  if (Math.abs(lat) < 1e-7 && Math.abs(lng) < 1e-7) {
    return null
  }
  return { lat, lng }
}

async function createSharpPipeline(
  filePath: string,
  buffer: Buffer
): Promise<{ pipeline: Sharp; width: number; height: number }> {
  if (isHeicBuffer(filePath, buffer)) {
    try {
      const decoded = await heicDecode({ buffer })
      const rawBuffer = Buffer.from(
        decoded.data.buffer,
        decoded.data.byteOffset,
        decoded.data.byteLength
      )
      return {
        pipeline: sharp(rawBuffer, {
          raw: {
            width: decoded.width,
            height: decoded.height,
            channels: 4
          }
        }),
        width: decoded.width,
        height: decoded.height
      }
    } catch {
      // Fallback to sharp in case file extension is misleading (e.g. JPEG saved as .heic)
    }
  }

  const meta = await sharp(buffer).metadata()
  const rawWidth = meta.width ?? 0
  const rawHeight = meta.height ?? 0
  const swapped = Boolean(meta.orientation && meta.orientation >= 5 && meta.orientation <= 8)

  return {
    pipeline: sharp(buffer).rotate(),
    width: swapped ? rawHeight : rawWidth,
    height: swapped ? rawWidth : rawHeight
  }
}

export async function ensurePhotoMediaCached(
  filePath: string,
  cacheDir: string
): Promise<{
  thumbKey: string
  previewKey: string
  width: number
  height: number
  regenerated: boolean
}> {
  const fileStat = await stat(filePath)
  if (fileStat.size > MAX_PHOTO_FILE_BYTES) {
    throw new Error('相片檔案過大（超過 150 MB 上限）')
  }
  const { thumbKey, previewKey } = buildMediaCacheKeys(filePath, fileStat.size, fileStat.mtimeMs)
  const thumbPath = join(cacheDir, thumbKey)
  const previewPath = join(cacheDir, previewKey)

  let width = 0
  let height = 0

  const hasThumb = await fileExists(thumbPath)
  const hasPreview = await fileExists(previewPath)

  if (hasThumb && hasPreview) {
    try {
      const previewBuffer = await readFile(previewPath)
      const previewMeta = await sharp(previewBuffer).metadata()
      width = previewMeta.width ?? 0
      height = previewMeta.height ?? 0
      if (width > 0 && height > 0) {
        return { thumbKey, previewKey, width, height, regenerated: false }
      }
    } catch {
      width = 0
      height = 0
    }
  }

  const buffer = await readFile(filePath)
  await mkdir(cacheDir, { recursive: true })
  const decoded = await createSharpPipeline(filePath, buffer)
  width = decoded.width
  height = decoded.height

  await Promise.all([
    decoded.pipeline
      .clone()
      .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(thumbPath),
    decoded.pipeline
      .clone()
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toFile(previewPath)
  ])

  return { thumbKey, previewKey, width, height, regenerated: true }
}

export async function processSinglePhoto(filePath: string, cacheDir: string): Promise<PhotoItem> {
  const fileStat = await stat(filePath)
  if (fileStat.size > MAX_PHOTO_FILE_BYTES) {
    throw new Error('相片檔案過大（超過 150 MB 上限）')
  }
  const buffer = await readFile(filePath)

  let exif: Record<string, unknown> | null = null
  try {
    exif = (await exifr.parse(buffer, {
      gps: true,
      tiff: true,
      exif: true
    })) as Record<string, unknown> | null
  } catch {
    exif = null
  }

  const exifDate = parseExifDate(exif?.DateTimeOriginal) ?? parseExifDate(exif?.CreateDate)
  const capturedAt = exifDate ?? fileStat.mtime.toISOString()
  const timeSource: PhotoItem['timeSource'] = exifDate ? 'exif' : 'mtime'

  const gps = extractGps(exif)
  const gpsSource: PhotoItem['gpsSource'] = gps ? 'exif' : 'none'

  const cached = await ensurePhotoMediaCached(filePath, cacheDir)

  return {
    id: randomUUID(),
    sourcePath: filePath,
    fileName: basename(filePath),
    capturedAt,
    timeSource,
    gps,
    gpsSource,
    width: cached.width,
    height: cached.height,
    thumbKey: cached.thumbKey,
    previewKey: cached.previewKey,
    hidden: false
  }
}

export async function importPhotoPaths(
  inputPaths: string[],
  cacheDir: string,
  onProgress?: (progress: PhotoImportProgress) => void
): Promise<PhotoImportResult> {
  const files = await collectImageFiles(inputPaths)
  const total = files.length

  if (total === 0) {
    onProgress?.({ total: 0, processed: 0, currentFile: '' })
    return { imported: [], skipped: [] }
  }

  const imported: PhotoItem[] = []
  const skipped: Array<{ path: string; reason: string }> = []
  let processed = 0
  let cursor = 0
  const concurrency = Math.min(3, total)

  async function worker(): Promise<void> {
    while (cursor < files.length) {
      const index = cursor
      cursor += 1
      const filePath = files[index]
      const fileName = basename(filePath)

      try {
        const photo = await processSinglePhoto(filePath, cacheDir)
        imported.push(photo)
      } catch (err) {
        const reason = err instanceof Error ? err.message : '圖片解析失敗'
        skipped.push({ path: filePath, reason })
      } finally {
        processed += 1
        onProgress?.({
          total,
          processed,
          currentFile: fileName
        })
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()))

  return { imported, skipped }
}
