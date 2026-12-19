import { spawn, type ChildProcess } from 'child_process'
import { once } from 'events'
import { existsSync } from 'fs'
import { createRequire } from 'module'
import type {
  ExportEncoderOption,
  ExportQualityPreset,
  VideoEncoderId
} from '@shared/types/export'
import { isSafeFfmpegOutputPath } from '@shared/utils/security'

const ALLOWED_ENCODERS = new Set<VideoEncoderId>([
  'libx264',
  'h264_nvenc',
  'h264_qsv',
  'h264_amf'
])

const MAX_STDERR_BYTES = 32 * 1024
const PROBE_TIMEOUT_MS = 5000
const KILL_ESCALATION_MS = 1500

const ENCODER_DEFINITIONS: Array<{ id: VideoEncoderId; label: string; hardware: boolean }> = [
  { id: 'libx264', label: 'H.264 軟體編碼 (libx264 · 最高相容性)', hardware: false },
  { id: 'h264_nvenc', label: 'NVIDIA NVENC 硬體加速', hardware: true },
  { id: 'h264_qsv', label: 'Intel Quick Sync (QSV) 硬體加速', hardware: true },
  { id: 'h264_amf', label: 'AMD AMF 硬體加速', hardware: true }
]

let cachedEncoderOptions: ExportEncoderOption[] | null = null

export interface FfmpegArgsParams {
  width: number
  height: number
  fps: 30 | 60
  encoder: VideoEncoderId
  quality?: ExportQualityPreset
  outputPath: string
}

export interface CapturableImageLike {
  getSize(): { width: number; height: number }
  toBitmap(): Buffer
  resize(options: { width: number; height: number; quality?: 'good' | 'better' | 'best' }): {
    toBitmap(): Buffer
  }
}

export function resolveFfmpegPath(): string {
  const req = createRequire(import.meta.url)
  const rawPath = req('ffmpeg-static') as string | null | undefined
  if (!rawPath || typeof rawPath !== 'string') {
    throw new Error('找不到內建 ffmpeg-static 執行檔路徑')
  }

  const unpackedPath = rawPath.includes('app.asar')
    ? rawPath.replace('app.asar', 'app.asar.unpacked')
    : rawPath

  if (existsSync(unpackedPath)) {
    return unpackedPath
  }
  if (existsSync(rawPath)) {
    return rawPath
  }

  throw new Error(`找不到 FFmpeg 執行檔：${unpackedPath}`)
}

export function computeMaxBitrateKbps(
  width: number,
  height: number,
  fps: 30 | 60,
  quality: ExportQualityPreset
): number {
  const minSide = Math.min(width, height)
  let base30: number
  if (minSide <= 1080) {
    base30 = quality === 'compact' ? 5500 : quality === 'balanced' ? 9000 : 18000
  } else if (minSide <= 1440) {
    base30 = quality === 'compact' ? 9000 : quality === 'balanced' ? 15000 : 30000
  } else {
    base30 = quality === 'compact' ? 14000 : quality === 'balanced' ? 22000 : 48000
  }
  const scaled = fps === 60 ? base30 * 1.3 : base30
  return Math.round(scaled / 500) * 500
}

function getCodecArgs(
  encoder: VideoEncoderId,
  quality: ExportQualityPreset,
  width: number,
  height: number,
  fps: 30 | 60
): string[] {
  const gop = String(fps * 2)
  const maxKbps = computeMaxBitrateKbps(width, height, fps, quality)
  const vbvArgs =
    quality === 'high' ? [] : ['-maxrate', `${maxKbps}k`, '-bufsize', `${maxKbps}k`]

  const commonTail = [
    '-pix_fmt',
    'yuv420p',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-movflags',
    '+faststart'
  ]

  switch (encoder) {
    case 'h264_nvenc':
      if (quality === 'compact') {
        return ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '28', '-b:v', '0', '-g', gop, ...vbvArgs, ...commonTail]
      }
      if (quality === 'balanced') {
        return ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '25', '-b:v', '0', '-spatial-aq', '1', '-g', gop, ...vbvArgs, ...commonTail]
      }
      return ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '19', '-b:v', '0', '-spatial-aq', '1', '-g', gop, ...commonTail]
    case 'h264_qsv':
      if (quality === 'compact') {
        return ['-c:v', 'h264_qsv', '-preset', 'fast', '-global_quality', '28', '-g', gop, ...vbvArgs, ...commonTail]
      }
      if (quality === 'balanced') {
        return ['-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', '25', '-g', gop, ...vbvArgs, ...commonTail]
      }
      return ['-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', '20', '-g', gop, ...commonTail]
    case 'h264_amf':
      if (quality === 'compact') {
        return ['-c:v', 'h264_amf', '-quality', 'speed', '-rc', 'cqp', '-qp_i', '28', '-qp_p', '28', '-g', gop, ...vbvArgs, ...commonTail]
      }
      if (quality === 'balanced') {
        return ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', '25', '-qp_p', '25', '-g', gop, ...vbvArgs, ...commonTail]
      }
      return ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', '19', '-qp_p', '19', '-g', gop, ...commonTail]
    case 'libx264':
    default:
      if (quality === 'compact') {
        return ['-c:v', 'libx264', '-preset', 'faster', '-crf', '26', '-g', gop, ...vbvArgs, ...commonTail]
      }
      if (quality === 'balanced') {
        return ['-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-g', gop, ...vbvArgs, ...commonTail]
      }
      return ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-g', gop, ...commonTail]
  }
}

export function buildFfmpegArgs(params: FfmpegArgsParams): string[] {
  const { width, height, fps, encoder, quality = 'balanced', outputPath } = params
  if (!ALLOWED_ENCODERS.has(encoder)) {
    throw new Error(`不支援的視訊編碼器：${String(encoder)}`)
  }
  if (!isSafeFfmpegOutputPath(outputPath)) {
    throw new Error('無效或不安全的輸出檔案路徑')
  }
  return [
    '-y',
    '-f',
    'rawvideo',
    '-vcodec',
    'rawvideo',
    '-pix_fmt',
    'bgra',
    '-s',
    `${width}x${height}`,
    '-r',
    String(fps),
    '-i',
    'pipe:0',
    ...getCodecArgs(encoder, quality, width, height, fps),
    outputPath
  ]
}

export function extractExactBgraFrame(
  image: CapturableImageLike,
  width: number,
  height: number
): Buffer {
  const expectedLength = width * height * 4
  const size = image.getSize()

  // Fast path 1: exact dimension match (single toBitmap() call, zero resize)
  if (size.width === width && size.height === height) {
    const raw = image.toBitmap()
    if (raw.length === expectedLength) {
      return raw
    }
  }

  // Fast path 2: tiny Windows DPI ceiling overshoot (0..8 px) -> exact row slice (~2ms vs ~250ms Lanczos3)
  const dw = size.width - width
  const dh = size.height - height
  if (dw >= 0 && dh >= 0 && dw <= 8 && dh <= 8 && (dw > 0 || dh > 0)) {
    const raw = image.toBitmap()
    const expectedRawLength = size.width * size.height * 4
    if (raw.length === expectedRawLength) {
      const srcStride = size.width * 4
      const dstStride = width * 4
      const cropped = Buffer.allocUnsafe(expectedLength)
      for (let y = 0; y < height; y++) {
        const srcStart = y * srcStride
        raw.copy(cropped, y * dstStride, srcStart, srcStart + dstStride)
      }
      return cropped
    }
  }

  // Fallback path: larger mismatch or HiDPI bitmap -> Chromium resize
  const rawBgra = image.resize({ width, height, quality: 'good' }).toBitmap()
  if (rawBgra.length !== expectedLength) {
    throw new Error(
      `影格緩衝區大小不符：預期 ${expectedLength} bytes (${width}x${height}x4)，實際 ${rawBgra.length} bytes（原始尺寸 ${size.width}x${size.height}）`
    )
  }

  return rawBgra
}

function runQuickCommand(
  binaryPath: string,
  args: string[],
  timeoutMs: number
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false

    const child = spawn(binaryPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    })

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try {
        child.kill('SIGKILL')
      } catch {
        // Ignore
      }
      resolve({ code: null, stdout, stderr })
    }, timeoutMs)

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < 256 * 1024) {
        stdout += chunk.toString('utf-8')
      }
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_STDERR_BYTES) {
        stderr += chunk.toString('utf-8')
      }
    })
    child.on('error', () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code: null, stdout, stderr })
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    })
  })
}

export async function probeEncoderAtResolution(
  encoder: VideoEncoderId,
  width: number,
  height: number,
  fps: 30 | 60,
  ffmpegPath?: string
): Promise<boolean> {
  if (!ALLOWED_ENCODERS.has(encoder)) {
    throw new Error(`不支援的視訊編碼器：${String(encoder)}`)
  }
  if (encoder === 'libx264') return true

  const binary = ffmpegPath ?? resolveFfmpegPath()
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `color=c=black:s=${width}x${height}:r=${fps}:d=0.05`,
    '-frames:v',
    '1',
    '-c:v',
    encoder,
    '-pix_fmt',
    'yuv420p',
    '-f',
    'null',
    '-'
  ]
  const res = await runQuickCommand(binary, args, PROBE_TIMEOUT_MS)
  return res.code === 0
}

export async function detectAvailableEncoders(ffmpegPath?: string): Promise<ExportEncoderOption[]> {
  if (cachedEncoderOptions && !ffmpegPath) {
    return cachedEncoderOptions.map((opt) => ({ ...opt }))
  }

  const binary = ffmpegPath ?? resolveFfmpegPath()
  const listed = await runQuickCommand(binary, ['-hide_banner', '-encoders'], PROBE_TIMEOUT_MS)
  const listText = `${listed.stdout}\n${listed.stderr}`

  const results: ExportEncoderOption[] = []
  for (const def of ENCODER_DEFINITIONS) {
    if (def.id === 'libx264') {
      results.push({ ...def, available: true })
      continue
    }

    const compiled = listText.includes(def.id)
    if (!compiled) {
      results.push({ ...def, available: false })
      continue
    }

    const works = await probeEncoderAtResolution(def.id, 256, 256, 30, binary)
    results.push({ ...def, available: works })
  }

  if (!ffmpegPath) {
    cachedEncoderOptions = results
  }

  return results.map((opt) => ({ ...opt }))
}

export class FfmpegPipeSession {
  private readonly child: ChildProcess
  private readonly expectedFrameBytes: number
  private readonly closePromise: Promise<{ code: number | null; signal: NodeJS.Signals | null }>
  private stderrTail = ''
  private closed = false
  private aborted = false
  private exitCode: number | null = null
  private spawnError: Error | null = null
  private abortWaiters = new Set<() => void>()

  constructor(params: FfmpegArgsParams, ffmpegPath?: string) {
    const binary = ffmpegPath ?? resolveFfmpegPath()
    const args = buildFfmpegArgs(params)
    this.expectedFrameBytes = params.width * params.height * 4

    this.child = spawn(binary, args, {
      stdio: ['pipe', 'ignore', 'pipe'],
      windowsHide: true
    })

    this.child.stderr?.on('data', (chunk: Buffer) => {
      this.stderrTail += chunk.toString('utf-8')
      if (this.stderrTail.length > MAX_STDERR_BYTES) {
        this.stderrTail = this.stderrTail.slice(-MAX_STDERR_BYTES)
      }
    })

    this.child.stdin?.on('error', () => {
      // Ignore EPIPE when FFmpeg exits early or is aborted; exit/close status carries the real reason
    })

    this.closePromise = new Promise((resolve) => {
      this.child.once('error', (err) => {
        this.spawnError = err
        this.closed = true
        this.flushAbortWaiters()
        resolve({ code: null, signal: null })
      })
      this.child.once('close', (code, signal) => {
        this.closed = true
        this.exitCode = code
        this.flushAbortWaiters()
        resolve({ code, signal })
      })
    })
  }

  private flushAbortWaiters(): void {
    for (const waiter of this.abortWaiters) {
      waiter()
    }
    this.abortWaiters.clear()
  }

  private formatFailure(prefix: string): Error {
    const tail = this.stderrTail.trim().split('\n').slice(-12).join('\n')
    const details = this.spawnError
      ? this.spawnError.message
      : tail || `exit code ${String(this.exitCode)}`
    return new Error(`${prefix}：${details}`)
  }

  async writeFrame(rawBgra: Buffer): Promise<void> {
    if (this.aborted) {
      throw new Error('匯出已取消')
    }
    if (rawBgra.length !== this.expectedFrameBytes) {
      throw new Error(
        `原始 BGRA 影格大小錯誤：預期 ${this.expectedFrameBytes} bytes，實際 ${rawBgra.length} bytes`
      )
    }

    const stdin = this.child.stdin
    if (this.closed || !stdin || stdin.destroyed || !stdin.writable) {
      await this.closePromise
      throw this.formatFailure('FFmpeg 子程序已提前結束')
    }

    const ok = stdin.write(rawBgra)
    if (ok) {
      return
    }

    // Backpressure wait raced against close/abort so we never deadlock on early FFmpeg termination
    await new Promise<void>((resolve, reject) => {
      let settled = false
      const cleanup = (): void => {
        stdin.removeListener('drain', onDrain)
        this.abortWaiters.delete(onInterrupt)
      }
      const onDrain = (): void => {
        if (settled) return
        settled = true
        cleanup()
        resolve()
      }
      const onInterrupt = (): void => {
        if (settled) return
        settled = true
        cleanup()
        if (this.aborted) {
          reject(new Error('匯出已取消'))
        } else {
          reject(this.formatFailure('FFmpeg 子程序於寫入背壓期間結束'))
        }
      }

      if (this.closed || this.aborted || stdin.destroyed) {
        onInterrupt()
        return
      }

      stdin.once('drain', onDrain)
      this.abortWaiters.add(onInterrupt)
    })
  }

  async finish(): Promise<void> {
    if (this.aborted) {
      await this.closePromise
      throw new Error('匯出已取消')
    }

    const stdin = this.child.stdin
    if (stdin && !stdin.destroyed && stdin.writable) {
      stdin.end()
    }

    const { code } = await this.closePromise
    if (this.aborted) {
      throw new Error('匯出已取消')
    }
    if (this.spawnError || code !== 0) {
      throw this.formatFailure('FFmpeg 編碼失敗')
    }
  }

  async abort(): Promise<void> {
    if (this.aborted && this.closed) {
      return
    }
    this.aborted = true
    this.flushAbortWaiters()

    try {
      this.child.stdin?.destroy()
    } catch {
      // Ignore
    }

    if (!this.closed) {
      try {
        this.child.kill('SIGTERM')
      } catch {
        // Ignore
      }

      const escalationTimer = setTimeout(() => {
        if (!this.closed) {
          try {
            this.child.kill('SIGKILL')
          } catch {
            // Ignore
          }
        }
      }, KILL_ESCALATION_MS)
      escalationTimer.unref?.()

      await this.closePromise
      clearTimeout(escalationTimer)
    }
  }
}
