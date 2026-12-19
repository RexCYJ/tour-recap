import { createHash } from 'crypto'
import { app, protocol } from 'electron'
import { readFile } from 'fs/promises'
import { join, resolve, sep } from 'path'
import { MEDIA_PROTOCOL } from '@shared/utils/mediaUrl'

export function getMediaCacheDir(): string {
  return join(app.getPath('userData'), 'media-cache')
}

export function buildMediaCacheKeys(
  sourcePath: string,
  size: number,
  mtimeMs: number
): { thumbKey: string; previewKey: string } {
  const hash = createHash('sha256')
    .update(`${sourcePath}|${size}|${Math.round(mtimeMs)}`)
    .digest('hex')
    .slice(0, 24)

  return {
    thumbKey: `${hash}_thumb.webp`,
    previewKey: `${hash}_preview.webp`
  }
}

export function isSafeMediaKey(key: string): boolean {
  if (!key || key.includes('..')) return false
  return /^[a-zA-Z0-9._-]+\.webp$/.test(key)
}

export function registerMediaProtocol(cacheDir: string): void {
  const resolvedCacheDir = resolve(cacheDir)
  protocol.handle(MEDIA_PROTOCOL, async (request) => {
    try {
      const url = new URL(request.url)
      const rawName = url.pathname.replace(/^\/+/, '')
      const key = decodeURIComponent(rawName)

      if (!isSafeMediaKey(key)) {
        return new Response('Invalid media key', { status: 400 })
      }

      const filePath = resolve(resolvedCacheDir, key)
      if (!filePath.startsWith(resolvedCacheDir + sep)) {
        return new Response('Invalid media key', { status: 400 })
      }
      const data = await readFile(filePath)
      return new Response(new Uint8Array(data), {
        status: 200,
        headers: {
          'Content-Type': 'image/webp',
          'Cache-Control': 'public, max-age=31536000, immutable'
        }
      })
    } catch {
      return new Response('Media not found', { status: 404 })
    }
  })
}
