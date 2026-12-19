/**
 * Shared security validation helpers for Electron main & renderer processes.
 * Zero external dependencies, O(1) runtime overhead.
 */

const NON_DRIVE_PROTOCOL_RE = /^[a-zA-Z][a-zA-Z0-9+.-]{1,}:/
const LOCAL_HTTP_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]'])

export function isUncOrDevicePath(filePath: string): boolean {
  if (typeof filePath !== 'string' || filePath.includes('\0')) {
    return true
  }
  const trimmed = filePath.trim()
  return trimmed.startsWith('\\\\') || trimmed.startsWith('//')
}

export function isSafeLocalFilePath(filePath: string): boolean {
  if (typeof filePath !== 'string') {
    return false
  }
  const trimmed = filePath.trim()
  if (!trimmed) {
    return false
  }
  return !isUncOrDevicePath(trimmed)
}

export function isSafeExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') {
    return false
  }
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export function isSafeMapStyleUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') {
    return false
  }
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:') {
      return true
    }
    if (parsed.protocol === 'http:') {
      return LOCAL_HTTP_HOSTNAMES.has(parsed.hostname.toLowerCase())
    }
    return false
  } catch {
    return false
  }
}

export function isSafeFfmpegOutputPath(filePath: string): boolean {
  if (!isSafeLocalFilePath(filePath)) {
    return false
  }
  const trimmed = filePath.trim()
  if (trimmed.startsWith('-')) {
    return false
  }
  if (NON_DRIVE_PROTOCOL_RE.test(trimmed)) {
    return false
  }
  return true
}

export function resolveMapAttributionText(styleUrl: string): string {
  if (typeof styleUrl === 'string' && styleUrl.toLowerCase().includes('openfreemap.org')) {
    return 'OpenFreeMap © OpenMapTiles · © OpenStreetMap contributors'
  }
  return 'Map data © OpenStreetMap contributors'
}
