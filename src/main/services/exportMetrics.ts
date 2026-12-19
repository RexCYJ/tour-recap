export interface ExportMetricsSnapshot {
  completedFrames: number
  fpsAvg: number
  etaSec: number
}

/**
 * Tracks rolling frame throughput over the last `windowSize` frames (default 30)
 * to produce stable ETA estimates during offline video export.
 */
export class ExportMetricsTracker {
  private readonly totalFrames: number
  private readonly windowSize: number
  private readonly timestamps: number[] = []
  private completedFrames = 0

  constructor(totalFrames: number, windowSize = 30, startMs: number = Date.now()) {
    this.totalFrames = Math.max(0, totalFrames)
    this.windowSize = Math.max(1, windowSize)
    this.timestamps.push(startMs)
  }

  recordFrame(nowMs: number = Date.now()): ExportMetricsSnapshot {
    this.completedFrames += 1
    this.timestamps.push(nowMs)

    // Keep at most `windowSize + 1` timestamps so we measure `<= windowSize` intervals
    const maxLen = this.windowSize + 1
    if (this.timestamps.length > maxLen) {
      this.timestamps.splice(0, this.timestamps.length - maxLen)
    }

    const intervals = this.timestamps.length - 1
    const elapsedMs = this.timestamps[this.timestamps.length - 1] - this.timestamps[0]
    const fpsAvg =
      intervals > 0 && elapsedMs > 0 ? Math.round(((intervals * 1000) / elapsedMs) * 100) / 100 : 0

    const remaining = Math.max(0, this.totalFrames - this.completedFrames)
    const etaSec = remaining === 0 ? 0 : fpsAvg > 0 ? Math.round((remaining / fpsAvg) * 10) / 10 : 0

    return {
      completedFrames: this.completedFrames,
      fpsAvg,
      etaSec
    }
  }
}
