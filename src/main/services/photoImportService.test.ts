import { mkdtemp, mkdir, readFile, rm, stat } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import sharp from 'sharp'
import { afterEach, describe, expect, it } from 'vitest'
import { importPhotoPaths } from './photoImportService'

describe('photoImportService', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (dir) {
        await rm(dir, { recursive: true, force: true })
      }
    }
  })

  it('scans folders recursively, generates WebP thumbnails/previews, falls back to mtime, and reuses cache', async () => {
    const rootDir = await mkdtemp(join(tmpdir(), 'tour-recap-photos-'))
    tempDirs.push(rootDir)
    const photosDir = join(rootDir, 'trip')
    const nestedDir = join(photosDir, 'day2')
    const cacheDir = join(rootDir, 'cache')
    await mkdir(nestedDir, { recursive: true })

    const jpgPath = join(photosDir, 'a.jpg')
    const pngPath = join(photosDir, 'b.png')
    const webpPath = join(nestedDir, 'c.webp')

    await sharp({
      create: { width: 800, height: 600, channels: 3, background: { r: 220, g: 100, b: 60 } }
    })
      .jpeg()
      .toFile(jpgPath)

    await sharp({
      create: { width: 400, height: 800, channels: 4, background: { r: 40, g: 160, b: 220, alpha: 1 } }
    })
      .png()
      .toFile(pngPath)

    await sharp({
      create: { width: 2400, height: 1200, channels: 3, background: { r: 60, g: 180, b: 100 } }
    })
      .webp()
      .toFile(webpPath)

    const progressUpdates: number[] = []
    const result = await importPhotoPaths([photosDir], cacheDir, (p) => {
      progressUpdates.push(p.processed)
    })

    expect(result.skipped).toEqual([])
    expect(result.imported).toHaveLength(3)
    expect(progressUpdates).toEqual([1, 2, 3])

    for (const item of result.imported) {
      expect(item.timeSource).toBe('mtime')
      expect(item.gps).toBeNull()
      expect(item.gpsSource).toBe('none')
      expect(item.width).toBeGreaterThan(0)
      expect(item.height).toBeGreaterThan(0)

      const thumbStat = await stat(join(cacheDir, item.thumbKey))
      const previewStat = await stat(join(cacheDir, item.previewKey))
      expect(thumbStat.size).toBeGreaterThan(0)
      expect(previewStat.size).toBeGreaterThan(0)
    }

    const webpItem = result.imported.find((p) => p.fileName === 'c.webp')
    expect(webpItem).toBeDefined()
    const previewBuffer = await readFile(join(cacheDir, webpItem!.previewKey))
    const previewMeta = await sharp(previewBuffer).metadata()
    expect(previewMeta.width).toBe(1600)
    expect(previewMeta.height).toBe(800)

    // Re-importing uses existing cache seamlessly
    const secondRun = await importPhotoPaths([jpgPath], cacheDir)
    expect(secondRun.imported).toHaveLength(1)
    expect(secondRun.imported[0].thumbKey).toBe(
      result.imported.find((p) => p.fileName === 'a.jpg')?.thumbKey
    )
  })
})
