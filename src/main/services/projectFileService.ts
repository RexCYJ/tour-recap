import { access, mkdir, readFile, rename, writeFile } from 'fs/promises'
import { basename, dirname, extname } from 'path'
import { parseTourProjectJson } from '@shared/schemas/projectSchema'
import type { PhotoItem, TourProject } from '@shared/types/project'
import { isSafeLocalFilePath } from '@shared/utils/security'
import {
  SUPPORTED_IMAGE_EXTENSIONS,
  collectImageFiles,
  ensurePhotoMediaCached
} from './photoImportService'

export const TOUR_PROJECT_EXTENSION = '.tourrecap'

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

export function ensureProjectExtension(filePath: string): string {
  const trimmed = filePath.trim()
  if (extname(trimmed).toLowerCase() === TOUR_PROJECT_EXTENSION) {
    return trimmed
  }
  return `${trimmed}${TOUR_PROJECT_EXTENSION}`
}

export async function saveProjectToFile(
  filePath: string,
  project: TourProject
): Promise<{ filePath: string; savedAt: string }> {
  const targetPath = ensureProjectExtension(filePath)
  if (!isSafeLocalFilePath(targetPath)) {
    throw new Error('不支援儲存至 UNC 網路路徑或無效路徑。')
  }
  const savedAt = new Date().toISOString()

  // Strip transient `missing` flags so saved JSON reflects pure project references
  const cleanedPhotos: Record<string, PhotoItem> = {}
  for (const [id, item] of Object.entries(project.photos)) {
    const { missing: _missing, ...rest } = item
    cleanedPhotos[id] = rest
  }

  const payload: TourProject = {
    ...project,
    schemaVersion: 1,
    updatedAt: savedAt,
    photos: cleanedPhotos
  }

  await mkdir(dirname(targetPath), { recursive: true })
  const tempPath = `${targetPath}.${Date.now()}.tmp`
  await writeFile(tempPath, JSON.stringify(payload, null, 2), 'utf-8')
  await rename(tempPath, targetPath)

  return { filePath: targetPath, savedAt }
}

export interface LoadProjectResult {
  filePath: string
  project: TourProject
  missingPhotoIds: string[]
  regeneratedCount: number
}

export async function loadProjectFromFile(
  filePath: string,
  mediaCacheDir: string
): Promise<LoadProjectResult> {
  const raw = await readFile(filePath, 'utf-8')
  const parsed = parseTourProjectJson(raw)
  if (!parsed.ok) {
    throw new Error(parsed.error)
  }

  const project = parsed.project
  const entries = Object.entries(project.photos)
  const updatedPhotos: Record<string, PhotoItem> = {}
  const missingPhotoIds: string[] = []
  let regeneratedCount = 0

  let cursor = 0
  const concurrency = Math.min(4, Math.max(1, entries.length))

  async function worker(): Promise<void> {
    while (cursor < entries.length) {
      const idx = cursor
      cursor += 1
      const [id, photo] = entries[idx]
      if (
        !isSafeLocalFilePath(photo.sourcePath) ||
        !SUPPORTED_IMAGE_EXTENSIONS.has(extname(photo.sourcePath).toLowerCase())
      ) {
        updatedPhotos[id] = { ...photo, missing: true }
        missingPhotoIds.push(id)
        continue
      }
      const exists = await pathExists(photo.sourcePath)
      if (!exists) {
        updatedPhotos[id] = { ...photo, missing: true }
        missingPhotoIds.push(id)
        continue
      }

      try {
        const cached = await ensurePhotoMediaCached(photo.sourcePath, mediaCacheDir)
        if (cached.regenerated) {
          regeneratedCount += 1
        }
        updatedPhotos[id] = {
          ...photo,
          thumbKey: cached.thumbKey,
          previewKey: cached.previewKey,
          width: cached.width || photo.width,
          height: cached.height || photo.height,
          missing: false
        }
      } catch {
        updatedPhotos[id] = { ...photo, missing: true }
        missingPhotoIds.push(id)
      }
    }
  }

  if (entries.length > 0) {
    await Promise.all(Array.from({ length: concurrency }, () => worker()))
  }

  // Keep original deterministic insertion order
  const orderedPhotos: Record<string, PhotoItem> = {}
  for (const [id] of entries) {
    orderedPhotos[id] = updatedPhotos[id]
  }

  return {
    filePath,
    project: {
      ...project,
      photos: orderedPhotos
    },
    missingPhotoIds: missingPhotoIds.sort((a, b) => a.localeCompare(b)),
    regeneratedCount
  }
}

export interface RelinkFolderResult {
  updatedPhotos: Record<string, PhotoItem>
  relinkedIds: string[]
  remainingMissingIds: string[]
}

function getParentDirName(filePath: string): string {
  return basename(dirname(filePath)).toLowerCase()
}

export async function relinkMissingPhotosInFolder(
  photos: Record<string, PhotoItem>,
  missingPhotoIds: string[],
  folderPath: string,
  mediaCacheDir: string
): Promise<RelinkFolderResult> {
  const candidates = await collectImageFiles([folderPath])
  const byFileName = new Map<string, string[]>()
  for (const candidatePath of candidates) {
    const key = basename(candidatePath).toLowerCase()
    const list = byFileName.get(key)
    if (list) {
      list.push(candidatePath)
    } else {
      byFileName.set(key, [candidatePath])
    }
  }

  const updatedPhotos: Record<string, PhotoItem> = {}
  const relinkedIds: string[] = []
  const remainingMissingIds: string[] = []

  for (const id of missingPhotoIds) {
    const photo = photos[id]
    if (!photo) continue

    const targetName = (photo.fileName || basename(photo.sourcePath)).toLowerCase()
    const matches = byFileName.get(targetName) ?? []
    if (matches.length === 0) {
      remainingMissingIds.push(id)
      continue
    }

    let chosen = matches[0]
    if (matches.length > 1) {
      const origParent = getParentDirName(photo.sourcePath)
      const parentMatch = matches.find((m) => getParentDirName(m) === origParent)
      if (parentMatch) {
        chosen = parentMatch
      }
    }

    try {
      const cached = await ensurePhotoMediaCached(chosen, mediaCacheDir)
      updatedPhotos[id] = {
        ...photo,
        sourcePath: chosen,
        fileName: basename(chosen),
        thumbKey: cached.thumbKey,
        previewKey: cached.previewKey,
        width: cached.width || photo.width,
        height: cached.height || photo.height,
        missing: false
      }
      relinkedIds.push(id)
    } catch {
      remainingMissingIds.push(id)
    }
  }

  return { updatedPhotos, relinkedIds, remainingMissingIds }
}

export async function relinkSinglePhotoFile(
  photo: PhotoItem,
  newFilePath: string,
  mediaCacheDir: string
): Promise<PhotoItem> {
  if (!isSafeLocalFilePath(newFilePath)) {
    throw new Error('不支援讀取 UNC 網路路徑或無效路徑。')
  }
  const exists = await pathExists(newFilePath)
  if (!exists) {
    throw new Error('所選的相片檔案不存在。')
  }
  const cached = await ensurePhotoMediaCached(newFilePath, mediaCacheDir)
  return {
    ...photo,
    sourcePath: newFilePath,
    fileName: basename(newFilePath),
    thumbKey: cached.thumbKey,
    previewKey: cached.previewKey,
    width: cached.width || photo.width,
    height: cached.height || photo.height,
    missing: false
  }
}
