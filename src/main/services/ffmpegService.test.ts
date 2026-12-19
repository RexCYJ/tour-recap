import { spawn } from 'child_process'
import { access, mkdtemp, rm, unlink } from 'fs/promises'
import { createRequire } from 'module'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  FfmpegPipeSession,
  buildFfmpegArgs,
  extractExactBgraFrame,
  resolveFfmpegPath
} from './ffmpegService'

const req = createRequire(import.meta.url)

function getFfprobePath(): string {
  const mod = req('ffprobe-static') as { path: string }
  return mod.path
}

function captureCommand(
  binary: string,
  args: string[]
): Promise<{ code: number | null; stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const stdoutChunks: Buffer[] = []
    let stderr = ''
    const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8')
    })
    child.once('error', reject)
    child.once('close', (code) => {
      resolve({ code, stdout: Buffer.concat(stdoutChunks), stderr })
    })
  })
}

const tempDirs: string[] = []

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
})

describe('ffmpegService', () => {
  it('builds SPEC-compliant FFmpeg arguments across quality presets and encoders', () => {
    const x264High = buildFfmpegArgs({
      width: 3840,
      height: 2160,
      fps: 30,
      encoder: 'libx264',
      quality: 'high',
      outputPath: 'out.mp4'
    })
    expect(x264High).toContain('bgra')
    expect(x264High).toContain('3840x2160')
    expect(x264High).toContain('libx264')
    expect(x264High).toContain('medium')
    expect(x264High).toContain('18')
    expect(x264High).toContain('yuv420p')
    expect(x264High).toContain('bt709')
    expect(x264High).toContain('+faststart')
    expect(x264High).not.toContain('-maxrate')

    const x264Balanced = buildFfmpegArgs({
      width: 3840,
      height: 2160,
      fps: 30,
      encoder: 'libx264',
      quality: 'balanced',
      outputPath: 'bal.mp4'
    })
    expect(x264Balanced).toContain('fast')
    expect(x264Balanced).toContain('23')
    expect(x264Balanced).toContain('-maxrate')
    expect(x264Balanced).toContain('22000k')

    const x264Compact = buildFfmpegArgs({
      width: 3840,
      height: 2160,
      fps: 60,
      encoder: 'libx264',
      quality: 'compact',
      outputPath: 'cmp.mp4'
    })
    expect(x264Compact).toContain('faster')
    expect(x264Compact).toContain('26')
    expect(x264Compact).toContain('-g')
    expect(x264Compact).toContain('120')
    expect(x264Compact).toContain('-maxrate')

    for (const hw of ['h264_nvenc', 'h264_qsv', 'h264_amf'] as const) {
      const args = buildFfmpegArgs({
        width: 1920,
        height: 1080,
        fps: 60,
        encoder: hw,
        quality: 'balanced',
        outputPath: 'hw.mp4'
      })
      expect(args).toContain(hw)
      expect(args).toContain('yuv420p')
      expect(args).toContain('bt709')
      expect(args).toContain('-maxrate')
    }
  })

  it('validates, fast-crops tiny DPI overshoots, and resizes BGRA buffers accurately', () => {
    const exactBuf = Buffer.alloc(4 * 2 * 4, 0xaa)
    const exactImg = {
      getSize: () => ({ width: 4, height: 2 }),
      toBitmap: () => exactBuf,
      resize: () => {
        throw new Error('Should not resize exact match')
      }
    }
    expect(extractExactBgraFrame(exactImg, 4, 2)).toBe(exactBuf)

    // Tiny DPI overshoot (6x4 -> 4x2) must use zero-resample row crop without calling resize()
    const oversized = Buffer.alloc(6 * 4 * 4, 0)
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 6; x++) {
        const i = (y * 6 + x) * 4
        oversized[i] = x + 1
        oversized[i + 1] = y + 1
        oversized[i + 2] = 0xcc
        oversized[i + 3] = 0xff
      }
    }
    const overshootImg = {
      getSize: () => ({ width: 6, height: 4 }),
      toBitmap: () => oversized,
      resize: () => {
        throw new Error('Should fast-crop small DPI overshoot without calling resize()')
      }
    }
    const cropped = extractExactBgraFrame(overshootImg, 4, 2)
    expect(cropped.length).toBe(4 * 2 * 4)
    // Verify row 0, col 3 and row 1, col 2 match source pixels exactly
    expect([cropped[3 * 4], cropped[3 * 4 + 1], cropped[3 * 4 + 2]]).toEqual([4, 1, 0xcc])
    const r1c2 = (1 * 4 + 2) * 4
    expect([cropped[r1c2], cropped[r1c2 + 1], cropped[r1c2 + 2]]).toEqual([3, 2, 0xcc])

    // Large size mismatch (>8px) falls back to resize()
    const resizedBuf = Buffer.alloc(4 * 2 * 4, 0xbb)
    const scaledImg = {
      getSize: () => ({ width: 20, height: 12 }),
      toBitmap: () => {
        throw new Error('Should not call toBitmap() before resize() on large mismatch')
      },
      resize: () => ({ toBitmap: () => resizedBuf })
    }
    expect(extractExactBgraFrame(scaledImg, 4, 2)).toBe(resizedBuf)

    const badImg = {
      getSize: () => ({ width: 4, height: 2 }),
      toBitmap: () => Buffer.alloc(10),
      resize: () => ({ toBitmap: () => Buffer.alloc(10) })
    }
    expect(() => extractExactBgraFrame(badImg, 4, 2)).toThrow(/大小不符/)
  })

  it('encodes raw BGRA pure-red frames to yuv420p bt709 MP4 without red/blue channel swap', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tour-recap-ffmpeg-test-'))
    tempDirs.push(dir)
    const outputPath = join(dir, 'red-test.mp4')
    const width = 320
    const height = 180
    const totalFrames = 6

    // Pure red in BGRA: B=0, G=0, R=255, A=255
    const redFrame = Buffer.alloc(width * height * 4)
    for (let i = 0; i < redFrame.length; i += 4) {
      redFrame[i] = 0
      redFrame[i + 1] = 0
      redFrame[i + 2] = 255
      redFrame[i + 3] = 255
    }

    const session = new FfmpegPipeSession({
      width,
      height,
      fps: 30,
      encoder: 'libx264',
      outputPath
    })
    for (let i = 0; i < totalFrames; i++) {
      await session.writeFrame(redFrame)
    }
    await session.finish()

    const ffprobePath = getFfprobePath()
    const probe = await captureCommand(ffprobePath, [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,pix_fmt,color_space,nb_frames',
      '-of',
      'json',
      outputPath
    ])
    expect(probe.code).toBe(0)
    const info = JSON.parse(probe.stdout.toString('utf-8')) as {
      streams: Array<{
        width: number
        height: number
        pix_fmt: string
        color_space: string
        nb_frames: string
      }>
    }
    const stream = info.streams[0]
    expect(stream.width).toBe(width)
    expect(stream.height).toBe(height)
    expect(stream.pix_fmt).toBe('yuv420p')
    expect(stream.color_space).toBe('bt709')
    expect(Number(stream.nb_frames)).toBe(totalFrames)

    // Decode first frame back to RGB24 and confirm red channel dominates (no R/B swap)
    const ffmpegPath = resolveFfmpegPath()
    const decoded = await captureCommand(ffmpegPath, [
      '-v',
      'error',
      '-i',
      outputPath,
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1'
    ])
    expect(decoded.code).toBe(0)
    expect(decoded.stdout.length).toBe(width * height * 3)
    const centerIdx = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 3
    const r = decoded.stdout[centerIdx]
    const g = decoded.stdout[centerIdx + 1]
    const b = decoded.stdout[centerIdx + 2]
    expect(r).toBeGreaterThan(210)
    expect(g).toBeLessThan(35)
    expect(b).toBeLessThan(35)
  }, 15000)

  it('aborts cleanly and releases file handle on Windows so partial file can be deleted', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tour-recap-ffmpeg-abort-'))
    tempDirs.push(dir)
    const outputPath = join(dir, 'aborted.mp4')
    const frame = Buffer.alloc(320 * 180 * 4, 0)

    const session = new FfmpegPipeSession({
      width: 320,
      height: 180,
      fps: 30,
      encoder: 'libx264',
      outputPath
    })
    await session.writeFrame(frame)
    await session.abort()

    // Try removing file if FFmpeg had already created it
    try {
      await unlink(outputPath)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err
      }
    }

    await expect(access(outputPath)).rejects.toThrow()
  }, 10000)

  it('rejects unsafe output paths and invalid encoder identifiers', () => {
    expect(() =>
      buildFfmpegArgs({
        width: 1920,
        height: 1080,
        fps: 30,
        encoder: 'libx264',
        outputPath: '-evil.mp4'
      })
    ).toThrow(/輸出檔案路徑/)

    expect(() =>
      buildFfmpegArgs({
        width: 1920,
        height: 1080,
        fps: 30,
        encoder: 'libx264',
        outputPath: '\\\\server\\share\\out.mp4'
      })
    ).toThrow(/輸出檔案路徑/)

    expect(() =>
      buildFfmpegArgs({
        width: 1920,
        height: 1080,
        fps: 30,
        encoder: 'libx264',
        outputPath: 'http://evil.example/out.mp4'
      })
    ).toThrow(/輸出檔案路徑/)

    expect(() =>
      buildFfmpegArgs({
        width: 1920,
        height: 1080,
        fps: 30,
        encoder: 'invalid_encoder' as 'libx264',
        outputPath: 'out.mp4'
      })
    ).toThrow(/編碼器/)
  })
})
