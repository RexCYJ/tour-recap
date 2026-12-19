import { describe, expect, it } from 'vitest'
import {
  isSafeExternalUrl,
  isSafeFfmpegOutputPath,
  isSafeLocalFilePath,
  isSafeMapStyleUrl,
  isUncOrDevicePath,
  resolveMapAttributionText
} from './security'

describe('security validation helpers', () => {
  it('detects UNC, device, and NUL-containing paths accurately', () => {
    expect(isUncOrDevicePath('\\\\server\\share\\photo.jpg')).toBe(true)
    expect(isUncOrDevicePath('//server/share/photo.jpg')).toBe(true)
    expect(isUncOrDevicePath('\\\\.\\PhysicalDrive0')).toBe(true)
    expect(isUncOrDevicePath('\\\\?\\C:\\temp\\a.jpg')).toBe(true)
    expect(isUncOrDevicePath('C:\\photos\\a.jpg\0.png')).toBe(true)
    expect(isUncOrDevicePath('C:\\photos\\a.jpg')).toBe(false)
    expect(isUncOrDevicePath('relative/out.mp4')).toBe(false)

    expect(isSafeLocalFilePath('E:\\trip\\photo.jpg')).toBe(true)
    expect(isSafeLocalFilePath('out.mp4')).toBe(true)
    expect(isSafeLocalFilePath('')).toBe(false)
    expect(isSafeLocalFilePath('   ')).toBe(false)
    expect(isSafeLocalFilePath('\\\\evil.invalid\\share\\a.jpg')).toBe(false)
  })

  it('allows only http/https for external URLs', () => {
    expect(isSafeExternalUrl('https://openstreetmap.org/copyright')).toBe(true)
    expect(isSafeExternalUrl('http://example.com')).toBe(true)
    expect(isSafeExternalUrl('file:///C:/Windows/System32/calc.exe')).toBe(false)
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeExternalUrl('ms-msdt:/id PCWDiagnostic')).toBe(false)
    expect(isSafeExternalUrl('smb://evil.host/share')).toBe(false)
    expect(isSafeExternalUrl('not-a-url')).toBe(false)
  })

  it('allows https or localhost http for map style URLs', () => {
    expect(isSafeMapStyleUrl('https://tiles.openfreemap.org/styles/positron')).toBe(true)
    expect(isSafeMapStyleUrl('http://localhost:8080/style.json')).toBe(true)
    expect(isSafeMapStyleUrl('http://127.0.0.1:8080/style.json')).toBe(true)
    expect(isSafeMapStyleUrl('http://[::1]:8080/style.json')).toBe(true)
    expect(isSafeMapStyleUrl('http://example.com/style.json')).toBe(false)
    expect(isSafeMapStyleUrl('file:///C:/style.json')).toBe(false)
    expect(isSafeMapStyleUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeMapStyleUrl('data:application/json,{}')).toBe(false)
  })

  it('blocks FFmpeg option injection, protocol URLs, and UNC output paths', () => {
    expect(isSafeFfmpegOutputPath('out.mp4')).toBe(true)
    expect(isSafeFfmpegOutputPath('C:\\Videos\\trip.mp4')).toBe(true)
    expect(isSafeFfmpegOutputPath('E:/Videos/trip.mp4')).toBe(true)
    expect(isSafeFfmpegOutputPath('-evil.mp4')).toBe(false)
    expect(isSafeFfmpegOutputPath(' -y')).toBe(false)
    expect(isSafeFfmpegOutputPath('pipe:1')).toBe(false)
    expect(isSafeFfmpegOutputPath('http://evil.example/out.mp4')).toBe(false)
    expect(isSafeFfmpegOutputPath('file:///C:/out.mp4')).toBe(false)
    expect(isSafeFfmpegOutputPath('tcp://127.0.0.1:1234')).toBe(false)
    expect(isSafeFfmpegOutputPath('\\\\server\\share\\out.mp4')).toBe(false)
    expect(isSafeFfmpegOutputPath('C:\\out.mp4\0.txt')).toBe(false)
  })

  it('resolves appropriate map attribution text', () => {
    expect(resolveMapAttributionText('https://tiles.openfreemap.org/styles/positron')).toBe(
      'OpenFreeMap © OpenMapTiles · © OpenStreetMap contributors'
    )
    expect(resolveMapAttributionText('https://tiles.openfreemap.org/styles/liberty')).toBe(
      'OpenFreeMap © OpenMapTiles · © OpenStreetMap contributors'
    )
    expect(resolveMapAttributionText('https://custom.tiles.example/style.json')).toBe(
      'Map data © OpenStreetMap contributors'
    )
  })
})
