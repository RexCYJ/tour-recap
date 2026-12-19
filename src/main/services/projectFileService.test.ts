import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import sharp from 'sharp'
import { afterEach, describe, expect, it } from 'vitest'
import { createEmptyProject } from '@shared/constants/defaults'
import { parseTourProjectJson } from '@shared/schemas/projectSchema'
import {
  ensureProjectExtension,
  loadProjectFromFile,
  relinkMissingPhotosInFolder,
  relinkSinglePhotoFile,
  saveProjectToFile
} from './projectFileService'

const tempDirs: string[] = []

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'tour-recap-proj-'))
  tempDirs.push(dir)
  return dir
}

async function createSampleJpeg(filePath: string, width = 80, height = 60): Promise<void> {
  await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 40, g: 120, b: 200 }
    }
  })
    .jpeg()
    .toFile(filePath)
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

describe('projectFileService (.tourrecap)', () => {
  it('saves and loads a .tourrecap project, regenerates missing cache, and strips transient flags', async () => {
    const root = await makeTempDir()
    const cacheDir = join(root, 'cache')
    const photoPath = join(root, 'taipei.jpg')
    await createSampleJpeg(photoPath, 100, 80)

    const project = createEmptyProject()
    project.name = '台北東京測試行程'
    project.canvas.theme = 'rococo'
    project.canvas.aspectRatio = '9:16' === '9:16' ? '16:9' : '16:9'
    project.canvas.orientation = 'portrait'
    project.photos['p1'] = {
      id: 'p1',
      sourcePath: photoPath,
      fileName: 'taipei.jpg',
      capturedAt: '2026-05-01T08:00:00.000Z',
      timeSource: 'exif',
      gps: { lat: 25.033, lng: 121.5654 },
      gpsSource: 'exif',
      width: 100,
      height: 80,
      thumbKey: 'stale_thumb.webp',
      previewKey: 'stale_preview.webp',
      hidden: false,
      missing: true
    }

    expect(ensureProjectExtension(join(root, 'trip'))).toMatch(/trip\.tourrecap$/)
    const saved = await saveProjectToFile(join(root, 'trip'), project)
    const loaded = await loadProjectFromFile(saved.filePath, cacheDir)

    expect(loaded.project.name).toBe('台北東京測試行程')
    expect(loaded.project.canvas.theme).toBe('rococo')
    expect(loaded.project.canvas.orientation).toBe('portrait')
    expect(loaded.missingPhotoIds).toEqual([])
    expect(loaded.regeneratedCount).toBe(1)
    expect(loaded.project.photos['p1'].missing).toBe(false)
    expect(loaded.project.photos['p1'].thumbKey).not.toBe('stale_thumb.webp')
  })

  it('rejects corrupted JSON and unsupported schemaVersion cleanly', async () => {
    const root = await makeTempDir()
    const cacheDir = join(root, 'cache')

    const corruptPath = join(root, 'corrupt.tourrecap')
    await writeFile(corruptPath, '{not valid json', 'utf-8')
    await expect(loadProjectFromFile(corruptPath, cacheDir)).rejects.toThrow(/JSON/)

    const futurePath = join(root, 'future.tourrecap')
    await writeFile(futurePath, JSON.stringify({ schemaVersion: 99 }), 'utf-8')
    await expect(loadProjectFromFile(futurePath, cacheDir)).rejects.toThrow(/schemaVersion/)
  })

  it('detects missing photos and relinks them via folder scan (preferring parent dir) and single file', async () => {
    const root = await makeTempDir()
    const cacheDir = join(root, 'cache')
    const movedRoot = join(root, 'moved')
    const subA = join(movedRoot, 'day1')
    const subB = join(movedRoot, 'day2')
    const { mkdir } = await import('fs/promises')
    await mkdir(subA, { recursive: true })
    await mkdir(subB, { recursive: true })

    const dupA = join(subA, 'IMG_0001.jpg')
    const dupB = join(subB, 'IMG_0001.jpg')
    const renamed = join(subB, 'RENAMED_0002.jpg')
    await createSampleJpeg(dupA, 64, 48)
    await createSampleJpeg(dupB, 96, 72)
    await createSampleJpeg(renamed, 120, 90)

    const project = createEmptyProject()
    project.photos['p1'] = {
      id: 'p1',
      sourcePath: join(root, 'old', 'day2', 'IMG_0001.jpg'),
      fileName: 'IMG_0001.jpg',
      capturedAt: '2026-05-01T08:00:00.000Z',
      timeSource: 'exif',
      gps: { lat: 35.6762, lng: 139.6503 },
      gpsSource: 'exif',
      width: 96,
      height: 72,
      thumbKey: '',
      previewKey: '',
      hidden: false
    }
    project.photos['p2'] = {
      id: 'p2',
      sourcePath: join(root, 'old', 'day2', 'ORIGINAL_0002.jpg'),
      fileName: 'ORIGINAL_0002.jpg',
      capturedAt: '2026-05-01T09:00:00.000Z',
      timeSource: 'exif',
      gps: { lat: 35.7148, lng: 139.7967 },
      gpsSource: 'exif',
      width: 120,
      height: 90,
      thumbKey: '',
      previewKey: '',
      hidden: false
    }

    const saved = await saveProjectToFile(join(root, 'trip.tourrecap'), project)
    const loaded = await loadProjectFromFile(saved.filePath, cacheDir)
    expect(loaded.missingPhotoIds).toEqual(['p1', 'p2'])

    const relinkFolder = await relinkMissingPhotosInFolder(
      loaded.project.photos,
      loaded.missingPhotoIds,
      movedRoot,
      cacheDir
    )
    expect(relinkFolder.relinkedIds).toEqual(['p1'])
    expect(relinkFolder.remainingMissingIds).toEqual(['p2'])
    expect(relinkFolder.updatedPhotos['p1'].sourcePath).toBe(dupB)
    expect(relinkFolder.updatedPhotos['p1'].missing).toBe(false)

    const relinkedSingle = await relinkSinglePhotoFile(
      loaded.project.photos['p2'],
      renamed,
      cacheDir
    )
    expect(relinkedSingle.sourcePath).toBe(renamed)
    expect(relinkedSingle.fileName).toBe('RENAMED_0002.jpg')
    expect(relinkedSingle.missing).toBe(false)
  })

  it('blocks UNC sourcePath probing, rejects unsafe styleUrl, and defaults showAttribution to true', async () => {
    const root = await makeTempDir()
    const cacheDir = join(root, 'cache')

    const project = createEmptyProject()
    project.photos['unc'] = {
      id: 'unc',
      sourcePath: '\\\\evil.invalid\\share\\pic.jpg',
      fileName: 'pic.jpg',
      capturedAt: '2026-05-01T08:00:00.000Z',
      timeSource: 'exif',
      gps: { lat: 25.033, lng: 121.5654 },
      gpsSource: 'exif',
      width: 100,
      height: 80,
      thumbKey: '',
      previewKey: '',
      hidden: false
    }

    const legacyObj = JSON.parse(JSON.stringify(project)) as {
      canvas: Record<string, unknown>
      map: Record<string, unknown>
    }
    delete legacyObj.canvas.showAttribution

    const legacyPath = join(root, 'legacy.tourrecap')
    await writeFile(legacyPath, JSON.stringify(legacyObj), 'utf-8')
    const loaded = await loadProjectFromFile(legacyPath, cacheDir)
    expect(loaded.missingPhotoIds).toEqual(['unc'])
    expect(loaded.project.photos['unc'].missing).toBe(true)
    expect(loaded.project.canvas.showAttribution).toBe(true)

    const badStyle = JSON.parse(JSON.stringify(project)) as { map: Record<string, unknown> }
    badStyle.map.styleUrl = 'file:///C:/style.json'
    const parsedBad = parseTourProjectJson(JSON.stringify(badStyle))
    expect(parsedBad.ok).toBe(false)
  })
})
