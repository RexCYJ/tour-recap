import { describe, expect, it } from 'vitest'
import { ExportMetricsTracker } from './exportMetrics'

describe('ExportMetricsTracker', () => {
  it('computes rolling average fps and eta over the last 30 frames', () => {
    const tracker = new ExportMetricsTracker(60, 30, 0)

    // First 30 frames at 100ms each (10 fps)
    let snap = tracker.recordFrame(100)
    for (let i = 2; i <= 30; i++) {
      snap = tracker.recordFrame(i * 100)
    }
    expect(snap.completedFrames).toBe(30)
    expect(snap.fpsAvg).toBeCloseTo(10, 2)
    expect(snap.etaSec).toBeCloseTo(3, 1)

    // Next 30 frames at 50ms each (20 fps) -> window should slide fully onto the faster rate
    for (let i = 1; i <= 29; i++) {
      snap = tracker.recordFrame(3000 + i * 50)
    }
    expect(snap.completedFrames).toBe(59)
    expect(snap.fpsAvg).toBeGreaterThan(18)
    expect(snap.etaSec).toBeLessThan(0.2)

    snap = tracker.recordFrame(3000 + 30 * 50)
    expect(snap.completedFrames).toBe(60)
    expect(snap.fpsAvg).toBeCloseTo(20, 2)
    expect(snap.etaSec).toBe(0)
  })
})
